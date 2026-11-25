import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { TIER_CONFIG, type Tier } from "./tier";
import { ORBIT_K } from "./orbit";
import { easeInOutCubic, tween } from "./tween";
import { diveValues, makeBlackout, makeStreaks, STREAK_DEPTH, warpValues } from "./transitions";
import { createInteractiveStars, type Pointer } from "./stars";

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

const HORIZON_R = 1.2;
const DISK_INNER = 1.9;
const DISK_OUTER = 8;
const TILT = THREE.MathUtils.degToRad(15);

const diskVert = /* glsl */ `
  attribute float radius;
  attribute float baseAngle;
  attribute float height;
  attribute float seed;
  uniform float uTime;
  uniform float uSpin;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uDiskFade;
  varying vec3 vColor;
  void main() {
    // Mirrors orbitAngle() in orbit.ts.
    float a = baseAngle + uTime * uSpin * ${ORBIT_K.toFixed(4)} / pow(radius, 1.5);
    vec3 p = vec3(cos(a) * radius, height, sin(a) * radius);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * (0.5 + seed) * uPixelRatio * (10.0 / -mv.z);
    float t = clamp((radius - ${DISK_INNER.toFixed(2)}) / ${(DISK_OUTER - DISK_INNER).toFixed(2)}, 0.0, 1.0);
    vec3 hot = vec3(1.0, 0.93, 0.97);
    vec3 pink = vec3(1.0, 0.42, 0.72);
    vec3 dim = vec3(0.30, 0.38, 0.58);
    vec3 col = mix(hot, pink, smoothstep(0.0, 0.18, t));
    col = mix(col, dim, smoothstep(0.15, 0.75, t));
    vColor = col * mix(0.9, 0.12, pow(t, 0.4)) * (0.5 + 0.5 * seed) * uDiskFade;
  }
`;

const diskFrag = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = 1.0 - smoothstep(0.0, 0.5, d);
    gl_FragColor = vec4(vColor * a, a);
  }
`;

function makeDisk(count: number) {
  const radius = new Float32Array(count);
  const baseAngle = new Float32Array(count);
  const height = new Float32Array(count);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = DISK_INNER + (DISK_OUTER - DISK_INNER) * Math.pow(Math.random(), 1.4); // denser near the hole
    radius[i] = r;
    baseAngle[i] = Math.random() * Math.PI * 2;
    height[i] = (Math.random() + Math.random() + Math.random() - 1.5) * (0.02 + 0.025 * r);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  // position is unused by the shader but three needs it for the draw count.
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("radius", new THREE.BufferAttribute(radius, 1));
  g.setAttribute("baseAngle", new THREE.BufferAttribute(baseAngle, 1));
  g.setAttribute("height", new THREE.BufferAttribute(height, 1));
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    vertexShader: diskVert,
    fragmentShader: diskFrag,
    uniforms: { uTime: { value: 0 }, uSpin: { value: 0 }, uSize: { value: 1.6 }, uPixelRatio: { value: 1 }, uDiskFade: { value: 1 } },
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false; // positions are computed in the shader
  return pts;
}

function makeStars(count: number) {
  const pos = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.randomDirection().multiplyScalar(60 + Math.random() * 60);
    v.toArray(pos, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(
    g,
    new THREE.PointsMaterial({ color: 0xc8d2ff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false }),
  );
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
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  scene.add(camera); // so its child streaks render

  const hole = new THREE.Group(); // horizon + ring + disk; positioned upper-right in resize()
  scene.add(hole);

  const horizon = new THREE.Mesh(new THREE.SphereGeometry(HORIZON_R, 48, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true }));
  const wireSrc = new THREE.SphereGeometry(HORIZON_R * 1.01, 18, 12);
  const wire = new THREE.LineSegments(
    new THREE.WireframeGeometry(wireSrc),
    new THREE.LineBasicMaterial({ color: 0x8fa2ff, transparent: true, opacity: 0.09, depthWrite: false }),
  );
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(HORIZON_R * 1.08, 0.022, 8, 160),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe6f2).multiplyScalar(0.7), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  );
  const disk = makeDisk(cfg.particles);
  disk.rotation.x = TILT; // near side tips down, so the camera sees the top face
  disk.material.uniforms.uSpin!.value = cfg.spin;
  disk.material.uniforms.uPixelRatio!.value = dpr;
  hole.add(horizon, wire, ring, disk);
  const stars = makeStars(tier === "high" ? 1800 : 900);
  scene.add(stars);
  const streaks = makeStreaks(tier === "high" ? 1500 : 600);
  camera.add(streaks);
  const blackout = makeBlackout();
  scene.add(blackout);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(dpr);
  const baseBloom = cfg.bloom === "full" ? 1.0 : 0.55;
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), baseBloom, 0, 0.3);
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
  let homeZ = 13;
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
    homeZ = 13 / Math.sqrt(Math.min(camera.aspect, 1)); // back off in portrait so the hole isn't oversized; the disk may run off the sides
    // Upper-right on wide screens, centred above the fold on narrow ones.
    const wide = camera.aspect > 1.1;
    hole.position.set(wide ? Math.min(camera.aspect, 2) * 2.2 : 0, wide ? 1.4 : 4, 0);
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

    const du = disk.material.uniforms;
    du.uTime!.value = time;
    du.uDiskFade!.value = wv.diskFade;
    horizon.material.opacity = wv.diskFade;
    wire.material.opacity = 0.09 * wv.diskFade;
    ring.material.opacity = wv.diskFade;
    stars.material.opacity = 0.55 * wv.diskFade;
    hole.visible = stars.visible = wv.diskFade > 0.001;

    const su = streaks.material.uniforms;
    su.uWarp!.value = wv.uWarp + dv.uWarp;
    su.uLen!.value = wv.streakLen + dv.streakLen;
    su.uTravel!.value = (su.uTravel!.value + (wv.speed + dv.speed) * dtSec) % STREAK_DEPTH;
    streaks.visible = su.uWarp!.value > 0.001;

    blackout.material.uniforms.uBlack!.value = dv.black;
    blackout.visible = dv.black > 0;
    camera.position.set(0, 0, homeZ).lerp(hole.position, dv.approach);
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
        if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      wireSrc.dispose();
      layer.dispose();
      bloom.dispose();
      output.dispose();
      composer.dispose();
      renderer.dispose();
      window.__scene = IDLE();
    },
  };
}
