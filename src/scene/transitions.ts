import * as THREE from "three";

// Transition looks as pure functions of the eased warp / dive amounts (0 = home, 1 = arrived).
export const WARP_CRUISE = { len: 2.5, speed: 10 };
const WARP_RUSH = { len: 22, speed: 140 };
const DIVE_DRIFT = { opacity: 0.3, len: 0.4, speed: 3 };

export function warpValues(p: number) {
  const rush = 4 * p * (1 - p); // 0 at both ends, peaks mid-transition
  return {
    uWarp: p,
    diskFade: 1 - p,
    streakLen: WARP_CRUISE.len * p + WARP_RUSH.len * rush,
    speed: WARP_CRUISE.speed * p + WARP_RUSH.speed * rush,
  };
}

export function diveValues(p: number) {
  const drift = THREE.MathUtils.smoothstep(p, 0.6, 1);
  return {
    approach: p,
    fov: 50 + 50 * p,
    bloom: 1 + 2 * p,
    black: THREE.MathUtils.smoothstep(p, 0.5, 0.9),
    uWarp: DIVE_DRIFT.opacity * drift,
    streakLen: DIVE_DRIFT.len * drift,
    speed: DIVE_DRIFT.speed * drift,
  };
}

export const STREAK_DEPTH = 80; // streaks live in camera space, z in [-STREAK_DEPTH, 0), and wrap when they pass the camera

const streakVert = /* glsl */ `
  attribute float tail;
  uniform float uTravel;
  uniform float uLen;
  uniform float uWarp;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.z = mod(p.z + uTravel, ${STREAK_DEPTH.toFixed(1)}) - ${STREAK_DEPTH.toFixed(1)};
    p.z -= tail * uLen;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    vAlpha = uWarp * (1.0 - 0.85 * tail) * smoothstep(${(-STREAK_DEPTH).toFixed(1)}, ${(-STREAK_DEPTH * 0.6).toFixed(1)}, p.z);
  }
`;

const streakFrag = /* glsl */ `
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(vec3(0.82, 0.87, 1.0) * vAlpha, vAlpha);
  }
`;

/** Streak starfield: each star is a segment from p to p - (0,0,uLen). Add it to the camera. */
export function makeStreaks(count: number) {
  const pos = new Float32Array(count * 6);
  const tail = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.5 + Math.random() * 28; // keep the centre of view clear
    const z = -Math.random() * STREAK_DEPTH;
    pos.set([Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z], i * 6);
    tail[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("tail", new THREE.BufferAttribute(tail, 1));
  const m = new THREE.ShaderMaterial({
    vertexShader: streakVert,
    fragmentShader: streakFrag,
    uniforms: { uTravel: { value: 0 }, uLen: { value: 0 }, uWarp: { value: 0 } },
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(g, m);
  lines.frustumCulled = false; // z is moved in the shader
  lines.renderOrder = 11; // above the black overlay, so dive keeps a faint starfield
  return lines;
}

/** Fullscreen black quad in clip space; uBlack is its alpha. */
export function makeBlackout() {
  const m = new THREE.ShaderMaterial({
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: "uniform float uBlack; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uBlack); }",
    uniforms: { uBlack: { value: 0 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  quad.frustumCulled = false;
  quad.renderOrder = 10;
  return quad;
}
