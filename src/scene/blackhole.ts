import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { TIER_CONFIG, type Tier } from "./tier";
import { easeInOutCubic, tween } from "./tween";
import { diveValues, makeBlackout, makeStreaks, STREAK_DEPTH, warpValues } from "./transitions";
import { createInteractiveStars, type Pointer } from "./stars";
import { makeDisk } from "./disk";
import { makeHorizon } from "./horizon";

export type SceneState = "home" | "warp" | "dive";

export interface SceneHandle {
  setState(s: SceneState): void;
  setParticles(on: boolean): void;
  dispose(): void;
}

declare global {
  interface Window {
    __scene: { frame: number; state: SceneState; progress: number; tier: Tier; particles: boolean };
  }
}

const IDLE = (): Window["__scene"] => ({ frame: 0, state: "home", progress: 1, tier: "none", particles: false });
if (typeof window !== "undefined") window.__scene ??= IDLE();

const CAM_Z = 13;
const FOV = 50;
// The reference looks near-orthographic; squashing the hole's depth cuts the perspective blow-up of the disk's near side.
const DEPTH_SQUASH = 0.25;

/** Where the hole sits, in world units at z=0: centre (x, y) and horizon radius (scale). Pure. */
export function holePlacement(aspect: number, fovDeg: number, camZ: number) {
  const halfH = camZ * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const halfW = halfH * aspect;
  // Fractions of the viewport (x, y from top-left; r of width). Portrait: centred, upper area, smaller.
  const f = aspect >= 1 ? { x: 0.72, y: 0.37, r: 0.12 } : { x: 0.5, y: 0.28, r: 0.2 };
  return {
    x: (2 * f.x - 1) * halfW,
    y: (1 - 2 * f.y) * halfH,
    scale: f.r * 2 * halfW,
  };
}

function makeStars(count: number, size: number, opacity: number) {
  const pos = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.randomDirection().multiplyScalar(60 + Math.random() * 60);
    v.toArray(pos, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(
    g,
    new THREE.PointsMaterial({ color: 0xf2f4ff, size, sizeAttenuation: false, transparent: true, opacity, depthWrite: false }),
  );
  pts.userData.opacity = opacity;
  return pts;
}

// Eased amounts each state settles at; every visual value is a pure function of these two numbers.
const TARGET: Record<SceneState, { warp: number; dive: number }> = {
  home: { warp: 0, dive: 0 },
  warp: { warp: 1, dive: 0 },
  dive: { warp: 0, dive: 1 },
};

export function createScene(canvas: HTMLCanvasElement, tier: Exclude<Tier, "none">): SceneHandle {
  let renderer: THREE.WebGLRenderer | undefined;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: tier === "high" });
    return liveScene(canvas, tier, renderer);
  } catch (e) {
    // Context creation or scene setup can fail even when detection said WebGL2 works; the page must still render.
    renderer?.dispose();
    console.warn("Black hole scene disabled:", e);
    let disposed = false;
    return {
      setState(s) {
        if (disposed) return;
        window.__scene.state = s;
        window.__scene.progress = 1;
      },
      setParticles(on) {
        if (!disposed) window.__scene.particles = on;
      },
      dispose() {
        if (disposed) return; // a later scene may own __scene by now
        disposed = true;
        window.__scene = IDLE();
      },
    };
  }
}

function liveScene(canvas: HTMLCanvasElement, tier: Exclude<Tier, "none">, renderer: THREE.WebGLRenderer): SceneHandle {
  const cfg = TIER_CONFIG[tier];
  renderer.setClearColor(0x000000, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, cfg.maxDpr);
  renderer.setPixelRatio(dpr);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
  scene.add(camera); // so its child streaks render

  const hole = new THREE.Group(); // horizon + ring + disk; positioned upper-right in resize()
  scene.add(hole);

  const horizon = makeHorizon(cfg.spin);
  const disk = makeDisk(Math.round(cfg.particles / 15), cfg.spin, dpr);
  hole.add(horizon.group, disk.group);
  // Sparse stars of varied size: many faint, a few bright.
  const stars = [makeStars(tier === "high" ? 700 : 400, 1.1, 0.5), makeStars(tier === "high" ? 90 : 50, 2.4, 0.85)];
  scene.add(...stars);
  const streaks = makeStreaks(tier === "high" ? 1500 : 600);
  camera.add(streaks);
  const blackout = makeBlackout();
  scene.add(blackout);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(dpr);
  // Light on home (the ring's glow is in its shader); the dive still ramps it up.
  const baseBloom = cfg.bloom === "full" ? 0.3 : 0.18;
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), baseBloom, 0, 0.75);
  // Mute the widest blur mips: their haze would turn the black horizon grey.
  bloom.compositeMaterial.uniforms.bloomFactors!.value = [1.0, 0.8, 0.45, 0.12, 0.0];
  const output = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(output);

  let state: SceneState = "home";
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let dirty = true; // a frame is owed (matters for the still tier, which only draws on demand)
  let disposed = false;
  let warpAmt = 0;
  let diveAmt = 0;
  let from = { warp: 0, dive: 0 };
  let clock = tween(0, 1, 0); // settled at load
  window.__scene = { frame: 0, state, progress: 1, tier, particles: true };

  // Interactive star layer ("particles" toggle).
  const layer = createInteractiveStars({ count: tier === "high" ? 1500 : 600, animated: cfg.animated });
  scene.add(layer.object);
  const pointer: Pointer = { x: 0, y: 0, active: false };
  const onPointer = (e: PointerEvent) => Object.assign(pointer, { x: e.clientX, y: e.clientY, active: true });
  // pointerout with no relatedTarget = the pointer left the window (touch fires it after a finger lifts).
  const onPointerOff = (e: PointerEvent) => {
    if (e.type === "pointercancel" || !e.relatedTarget) pointer.active = false;
  };
  window.addEventListener("pointermove", onPointer);
  window.addEventListener("pointerdown", onPointer);
  window.addEventListener("pointerout", onPointerOff);
  window.addEventListener("pointercancel", onPointerOff);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    const p = holePlacement(camera.aspect, FOV, CAM_Z);
    hole.position.set(p.x, p.y, 0);
    hole.scale.set(p.scale, p.scale, p.scale * DEPTH_SQUASH);
  }

  function update(dtSec: number, now: number) {
    time += dtSec;
    const k = clock.value(now);
    const e = easeInOutCubic(k);
    warpAmt = from.warp + (TARGET[state].warp - from.warp) * e;
    diveAmt = from.dive + (TARGET[state].dive - from.dive) * e;
    window.__scene.progress = k;
    const wv = warpValues(warpAmt);
    const dv = diveValues(diveAmt);

    horizon.update(time, wv.diskFade);
    disk.update(time, wv.diskFade, hole.scale.x);
    for (const s of stars) {
      s.material.opacity = s.userData.opacity * wv.diskFade;
      s.visible = wv.diskFade > 0.001;
    }
    hole.visible = wv.diskFade > 0.001;

    const su = streaks.material.uniforms;
    su.uWarp!.value = wv.uWarp + dv.uWarp;
    su.uLen!.value = wv.streakLen + dv.streakLen;
    su.uTravel!.value = (su.uTravel!.value + (wv.speed + dv.speed) * dtSec) % STREAK_DEPTH;
    streaks.visible = su.uWarp!.value > 0.001;

    blackout.material.uniforms.uBlack!.value = dv.black;
    blackout.visible = dv.black > 0;
    camera.position.set(0, 0, CAM_Z).lerp(hole.position, dv.approach);
    camera.fov = dv.fov;
    camera.updateProjectionMatrix();
    bloom.strength = baseBloom * dv.bloom;
  }

  function renderFrame() {
    composer.render();
    dirty = false;
    window.__scene.frame++;
  }

  function tick(now: number) {
    raf = 0;
    if (document.hidden) return; // resumed by onVisibility
    const dt = Math.min(Math.max(now - last, 0) / 1000, 0.1); // clamp so a long stall doesn't jump the disk
    update(dt, now);
    last = now;
    layer.update(dt, pointer, camera);
    renderFrame();
    if (cfg.animated) raf = requestAnimationFrame(tick);
  }

  function start() {
    if (raf || disposed) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  const onResize = () => {
    if (disposed) return;
    resize();
    dirty = true;
    start();
  };
  const onVisibility = () => {
    if (!document.hidden && (cfg.animated || dirty)) start();
  };

  resize();
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibility);
  start();

  return {
    setState(s) {
      if (disposed) return;
      // Retarget from the current interpolated amounts, so reversing or switching mid-transition never jumps.
      state = s;
      from = { warp: warpAmt, dive: diveAmt };
      clock = tween(0, 1, cfg.transitionMs);
      window.__scene.state = s;
      window.__scene.progress = cfg.transitionMs > 0 ? 0 : 1;
      dirty = true;
      start();
    },
    setParticles(on) {
      if (disposed) return;
      layer.setVisible(on);
      window.__scene.particles = on;
      dirty = true;
      start();
    },
    dispose() {
      if (disposed) return; // a later scene may own __scene by now
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pointerout", onPointerOff);
      window.removeEventListener("pointercancel", onPointerOff);
      raf = 0;
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      scene.traverse((o) => {
        // THREE.Line covers LineSegments; the smoke layers share one geometry, and a repeat dispose is a no-op.
        if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      layer.dispose();
      bloom.dispose();
      output.dispose();
      composer.dispose();
      renderer.dispose();
      window.__scene = IDLE();
    },
  };
}
