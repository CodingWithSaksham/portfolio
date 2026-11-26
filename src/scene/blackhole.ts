import * as THREE from "three";
import { isSoftwareRenderer, renderPath, TIER_CONFIG, type Tier } from "./tier";
import { easeInOutCubic, tween } from "./tween";
import { diveValues, makeBlackout, makeStreaks, STREAK_DEPTH, warpValues } from "./transitions";
import { createInteractiveStars, type Pointer } from "./stars";
import { createRaymarch, type TraceView } from "./raymarch";
import { placement, projection } from "./raymarch/math";
import { createPost } from "./raymarch/post";
import { createShards } from "./shards";
import { setStill } from "./still";
import { postPixelRatio } from "./raymarch/overlay-math";

export type SceneState = "home" | "warp" | "dive";

export interface SceneHandle {
  setState(s: SceneState): void;
  setParticles(on: boolean): void;
  /** Traced render scale on the animated tier (the probe's ladder); ignored elsewhere. */
  setScale(scale: number): void;
  dispose(): void;
}

declare global {
  interface Window {
    __scene: { frame: number; state: SceneState; progress: number; tier: Tier; particles: boolean; traced: number };
  }
}

const IDLE = (): Window["__scene"] => ({ frame: 0, state: "home", progress: 1, tier: "none", particles: false, traced: 0 });
if (typeof window !== "undefined") window.__scene ??= IDLE();

// Raster camera for the interactive stars, streaks and blackout.
const CAM_Z = 13;
const FOV = 50;

// Traced camera, in r_s units: far enough to look near-orthographic, like the reference.
const TRACE_DIST = 40;
// 72 deg from face-on, steeper than the breakdown's 75-80: measured on the reference, the near band (0.413-0.489) and lower arc
// (0.524-0.572) line up best at 18 deg (0.399-0.483, 0.533-0.582); 15 deg puts the band at 0.392-0.469 and 12 deg at the shadow's centre.
const ELEVATION = THREE.MathUtils.degToRad(18); // above the disk plane
const ROLL = THREE.MathUtils.degToRad(6); // the near disk edge slants down to the right

/** Traced view for an aspect and dive amount: the camera looks at the hole and flies in as `dive` → 1. */
function traceView(aspect: number, dive: number): TraceView {
  const dist = 1.2 + (TRACE_DIST - 1.2) * (1 - dive) ** 2;
  const pos = new THREE.Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION)).multiplyScalar(dist);
  const fwd = pos.clone().negate().normalize();
  const right = new THREE.Vector3().crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd);
  const r = right.clone().multiplyScalar(Math.cos(ROLL)).addScaledVector(up, Math.sin(ROLL));
  const u = up.multiplyScalar(Math.cos(ROLL)).addScaledVector(right, -Math.sin(ROLL));
  const basis = new THREE.Matrix3().set(r.x, u.x, fwd.x, r.y, u.y, fwd.y, r.z, u.z, fwd.z);
  return { pos, basis, ...projection(aspect, TRACE_DIST, dive) };
}

function rendererName(renderer: THREE.WebGLRenderer): string | null {
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
}

/** Software renderers (unless the tier is forced) get the prebaked still instead of ray tracing. */
function showPrebakedStill(on: boolean) {
  // index.css keys off this attribute to show src/assets/blackhole-still.webp (tier none uses data-scene-tier instead).
  setStill(on);
  if (on) document.documentElement.dataset.sceneStill = "prebaked";
  else delete document.documentElement.dataset.sceneStill;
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
    showPrebakedStill(true); // the page still gets the black hole, not just the gradient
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
      setScale() {},
      dispose() {
        if (disposed) return; // a later scene may own __scene by now
        disposed = true;
        showPrebakedStill(false);
        window.__scene = IDLE();
      },
    };
  }
}

function liveScene(canvas: HTMLCanvasElement, tier: Exclude<Tier, "none">, renderer: THREE.WebGLRenderer): SceneHandle {
  const cfg = TIER_CONFIG[tier];
  const moving = tier !== "still"; // raster motion: interactive stars and transition tweens
  renderer.setClearColor(0x000000, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, cfg.maxDpr);
  renderer.setPixelRatio(dpr);
  const forced = new URLSearchParams(location.search).get("tier") === tier;
  const { prebaked, gasLite } = renderPath(tier, forced, isSoftwareRenderer(rendererName(renderer)));
  showPrebakedStill(prebaked);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
  scene.add(camera); // so its child streaks render
  const holeWorld = new THREE.Vector3(); // the hole's spot on the z = 0 plane, where the raster camera dives

  const rm = createRaymarch(renderer, { steps: cfg.geodesicSteps, samples: cfg.diskSamples, gasLite });
  rm.setGasCamera(traceView(1, 0).pos); // the gas strata follow the home view (its position doesn't depend on aspect)
  // Phones get a lighter still frame.
  rm.setScale(!cfg.animated && window.innerWidth <= 768 ? 0.75 : cfg.startScale);
  if (!prebaked) {
    scene.add(rm.display);
    rm.warm(); // the prebaked (software) path never compiles the trace shader
  }
  const streaks = makeStreaks(tier === "high" ? 1500 : 600);
  camera.add(streaks);
  const blackout = makeBlackout();
  scene.add(blackout);
  const post = createPost(renderer, scene, camera, dpr);
  const shards = createShards();
  scene.add(shards.object);
  let cssW = 1;
  let cssH = 1;

  let state: SceneState = "home";
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let disposed = false;
  let warpAmt = 0;
  let diveAmt = 0;
  let bloom = 1;
  let from = { warp: 0, dive: 0 };
  let clock = tween(0, 1, 0); // settled at load
  window.__scene = { frame: 0, state, progress: 1, tier, particles: true, traced: 0 };

  // Interactive star layer ("particles" toggle).
  const layer = createInteractiveStars({ count: tier === "high" ? 1500 : 600, animated: moving });
  scene.add(layer.object);
  // the scene draws into the post chain at postPixelRatio, so point sizes must use it, not the screen dpr
  (layer.object.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = postPixelRatio(dpr);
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
    post.setSize(w, h);
    cssW = w;
    cssH = h;
    camera.aspect = w / h;
    const f = placement(camera.aspect);
    const halfH = CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
    holeWorld.set((2 * f.x - 1) * halfH * camera.aspect, (1 - 2 * f.y) * halfH, 0);
    post.setHole(f.x * w, f.y * h, f.r * w);
    rm.setSize(w, h, projection(camera.aspect, TRACE_DIST, 0).tanX); // CSS pixels: a HiDPI screen doesn't multiply the tracing cost
    if (!cfg.animated) rm.setView(traceView(camera.aspect, 0), 0);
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

    rm.setFade(wv.diskFade * (1 - dv.black));
    shards.update(cssW, cssH, time, cfg.animated, wv.diskFade * (1 - dv.black));
    const su = streaks.material.uniforms;
    su.uWarp!.value = wv.uWarp + dv.uWarp;
    su.uLen!.value = wv.streakLen + dv.streakLen;
    su.uTravel!.value = (su.uTravel!.value + (wv.speed + dv.speed) * dtSec) % STREAK_DEPTH;
    streaks.visible = su.uWarp!.value > 0.001;

    blackout.material.uniforms.uBlack!.value = dv.black;
    blackout.visible = dv.black > 0;
    camera.position.set(0, 0, CAM_Z).lerp(holeWorld, dv.approach);
    camera.fov = dv.fov;
    camera.updateProjectionMatrix();
    bloom = dv.bloom;
  }

  /** Ray trace: every frame on the animated tier; on low/still, bands of the one still frame once no transition runs. */
  function trace(dtMs: number, now: number) {
    if (prebaked || !rm.display.visible) return;
    if (cfg.animated) {
      rm.setView(traceView(camera.aspect, diveAmt), time); // the dive flies the traced camera into the hole
      if (rm.renderFull()) window.__scene.traced++;
      return;
    }
    // A tween that doesn't move anything (e.g. "home" at load) must not hold the still frame back.
    const still = from.warp === TARGET[state].warp && from.dive === TARGET[state].dive;
    if ((still || clock.done(now)) && rm.renderBand(dtMs)) window.__scene.traced++;
  }

  // A frame is owed: on demand for the still tier, and until a still trace is done.
  let dirty = true;
  const owed = () => dirty || (!prebaked && !cfg.animated && rm.pending && rm.display.visible);

  function tick(now: number) {
    raf = 0;
    if (document.hidden) return; // resumed by onVisibility
    const dtMs = Math.max(now - last, 0);
    const dt = Math.min(dtMs / 1000, 0.1); // clamp so a long stall doesn't jump the disk
    update(dt, now);
    last = now;
    layer.update(dt, pointer, camera);
    trace(dtMs, now);
    post.render(bloom, { time, animated: cfg.animated, ring: 1 - THREE.MathUtils.smoothstep(diveAmt, 0, 0.15) }); // the streaks stay at the home hole, so leave early
    dirty = false;
    window.__scene.frame++;
    if (moving || owed()) raf = requestAnimationFrame(tick);
  }

  function start() {
    if (raf || disposed) return;
    last = performance.now();
    rm.resetPacing();
    raf = requestAnimationFrame(tick);
  }

  const onResize = () => {
    if (disposed) return;
    resize();
    dirty = true;
    start();
  };
  const onVisibility = () => {
    if (!document.hidden && (moving || owed())) start();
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
    setScale(scale) {
      if (disposed || !cfg.animated) return;
      rm.setScale(scale);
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
        // THREE.Line covers LineSegments; a repeat dispose is a no-op.
        if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      layer.dispose();
      shards.dispose();
      rm.dispose();
      post.dispose();
      renderer.dispose();
      showPrebakedStill(false);
      window.__scene = IDLE();
    },
  };
}
