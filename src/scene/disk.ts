import * as THREE from "three";
import { ORBIT_K } from "./orbit";

// Units: horizon radius = 1. The group is scaled to the viewport in blackhole.ts.
export const DISK_INNER = 1.05;
export const DISK_OUTER = 3.8;
const TILT = THREE.MathUtils.degToRad(14); // from edge-on
const ROLL = THREE.MathUtils.degToRad(-4); // the reference band sits lower on the right
// Orbit speed uses radius * ORBIT_UNIT, so the inner disk turns about once per 12 s.
const ORBIT_UNIT = 2;
const FLOW_T = 6; // seconds per smoke flow cycle
// Far/near split in the disk plane. Above 0 so the disk's sides (θ ≈ 0, π) draw in front of the photon ring, as in the reference.
const SPLIT = 0.8;
// [height above the mid-plane, opacity weight]
const SMOKE_LAYERS: [number, number][] = [
  [-0.22, 0.85],
  [0, 1],
  [0.22, 0.85],
];

const K = (ORBIT_K / Math.pow(ORBIT_UNIT, 1.5)).toFixed(5);

/** Value noise, fbm and orbit-streaked smoke, shared by the disk and the lensed arch in horizon.ts. */
export const SMOKE_GLSL = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      s += a * noise(p);
      p = p * 2.03 + 11.7;
      a *= 0.5;
    }
    return s;
  }
  // Cheaper 3-octave fbm for the domain warp: its fine octaves were invisible after warping.
  float fbm3(vec3 p) {
    return 0.5 * noise(p) + 0.25 * noise(p * 2.03 + 11.7) + 0.125 * noise(p * 4.12 + 35.5);
  }
  // Periodic in angle (no atan seam), low frequency along the orbit and high across it, so it reads as streaks.
  float smoke(float r, float th, float seed) {
    vec3 q = vec3(cos(th) * 2.0, sin(th) * 2.0, r * 1.9 + seed);
    q += 1.2 * vec3(fbm3(q * 1.7 + 3.1), fbm3(q * 1.7 + 7.7), fbm3(q * 1.7)) - 0.6; // domain warp: turbulent wisps
    return fbm(q);
  }
  // Keplerian shear (mirrors orbitAngle in orbit.ts) without endless wind-up: two phases cross-faded.
  // STATIC_SMOKE (spin 0: low and still tiers) samples once instead of cross-fading two phases.
  float flowSmoke(float r, float th, float t, float seed) {
  #ifdef STATIC_SMOKE
    return smoke(r, th, seed);
  #endif
    float rate = ${K} / pow(r, 1.5);
    float p1 = fract(t / ${FLOW_T.toFixed(1)});
    float p2 = fract(t / ${FLOW_T.toFixed(1)} + 0.5);
    float w = 1.0 - abs(2.0 * p1 - 1.0);
    return w * smoke(r, th - rate * ${FLOW_T.toFixed(1)} * p1, seed) + (1.0 - w) * smoke(r, th - rate * ${FLOW_T.toFixed(1)} * p2, seed);
  }
`;

/** Shader defines for the smoke materials: a still disk (spin 0) samples its smoke once per pixel. */
export const smokeDefines = (spin: number): Record<string, string> => (spin === 0 ? { STATIC_SMOKE: "" } : {});

export const planeVert = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Local +y is the far side of the disk. uSide picks the half, so the far half can draw before the photon ring and the near half after it.
const smokeFrag = /* glsl */ `
  uniform float uTime;
  uniform float uSpin;
  uniform float uFade;
  uniform float uSide;
  uniform float uSeed;
  uniform float uWeight;
  uniform float uInner;
  varying vec2 vP;
  ${SMOKE_GLSL}
  void main() {
    float r = length(vP);
    // Also skip pixels inside the rim, where edge below is 0 for any noise value.
    if ((vP.y - ${SPLIT.toFixed(2)}) * uSide < 0.0 || r > ${DISK_OUTER.toFixed(2)} || r < uInner - 0.18) discard;
    float th = atan(vP.y, vP.x);
    float n = flowSmoke(r, th, uTime * uSpin, uSeed);
    float edge = smoothstep(uInner - 0.05, uInner + 0.3, r + 0.25 * (n - 0.5)) * (1.0 - smoothstep(2.5, ${DISK_OUTER.toFixed(2)}, r));
    float core = exp(-(r - 1.15) * 0.9);
    float wisps = smoothstep(0.3, 0.78, n);
    float limb = mix(0.65, 1.25, abs(vP.x) / r); // fake path length: a thick disk seen near edge-on is densest along its long axis
    float a = clamp(edge * limb * (core + wisps * (0.2 + 0.8 * core)), 0.0, 0.95) * uWeight * uFade;
    vec3 hot = vec3(0.86, 0.68, 0.72);
    vec3 cool = vec3(0.24, 0.29, 0.36);
    vec3 col = mix(hot, cool, smoothstep(1.5, 3.7, r)) * (0.75 + 0.4 * n);
    gl_FragColor = vec4(col * a, a);
  }
`;

const dustVert = /* glsl */ `
  attribute float radius;
  attribute float baseAngle;
  attribute float height;
  attribute float seed;
  uniform float uTime;
  uniform float uSpin;
  uniform float uPixelRatio;
  uniform float uScale;
  uniform float uFade;
  varying float vA;
  void main() {
    // Mirrors orbitAngle() in orbit.ts, with radius in orbit units.
    float a = baseAngle + uTime * uSpin * ${ORBIT_K.toFixed(4)} / pow(radius * ${ORBIT_UNIT.toFixed(1)}, 1.5);
    vec4 mv = modelViewMatrix * vec4(cos(a) * radius, sin(a) * radius, height, 1.0);
    gl_Position = projectionMatrix * mv;
    float big = step(0.985, seed); // a few bright grains among fine ones
    gl_PointSize = (1.2 + 2.6 * big) * uPixelRatio * uScale / -mv.z * 6.5;
    vA = (0.25 + 0.75 * big) * (1.0 - smoothstep(2.8, 4.2, radius)) * uFade;
  }
`;

const dustFrag = /* glsl */ `
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = (1.0 - smoothstep(0.1, 0.5, d)) * vA;
    gl_FragColor = vec4(vec3(1.0, 0.95, 0.97) * a, a);
  }
`;

function makeDust(count: number) {
  const radius = new Float32Array(count);
  const baseAngle = new Float32Array(count);
  const height = new Float32Array(count);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 1.15 + 3.0 * Math.pow(Math.random(), 1.3); // denser near the hole
    radius[i] = r;
    baseAngle[i] = Math.random() * Math.PI * 2;
    height[i] = (Math.random() + Math.random() + Math.random() - 1.5) * 0.12 * r;
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  // position is unused by the shader but three needs it for the draw count.
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("radius", new THREE.BufferAttribute(radius, 1));
  g.setAttribute("baseAngle", new THREE.BufferAttribute(baseAngle, 1));
  g.setAttribute("height", new THREE.BufferAttribute(height, 1));
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const pts = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: dustVert,
      fragmentShader: dustFrag,
      uniforms: {
        uTime: { value: 0 },
        uSpin: { value: 0 },
        uPixelRatio: { value: 1 },
        uScale: { value: 1 },
        uFade: { value: 1 },
      },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  pts.frustumCulled = false; // positions are computed in the shader
  pts.renderOrder = 5;
  return pts;
}

/** Faint concentric orbit circles in the disk plane (ellipses on screen), one LineSegments object. */
function makeOrbitLines() {
  const radii = [1.35, 1.6, 1.9, 2.25, 2.65, 3.1, 3.55, 4.0];
  const N = 256;
  const pos: number[] = [];
  for (const r of radii)
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      pos.push(Math.cos(a0) * r, Math.sin(a0) * r, 0, Math.cos(a1) * r, Math.sin(a1) * r, 0);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(
    g,
    new THREE.LineBasicMaterial({ color: 0xc9d0dc, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  lines.renderOrder = 4;
  return lines;
}

export function makeDisk(dustCount: number, spin: number, pixelRatio: number) {
  const group = new THREE.Group();
  group.rotation.z = ROLL;
  const plane = new THREE.Group(); // local XY = disk plane, +y tipped away from the camera
  plane.rotation.x = -(Math.PI / 2 - TILT);
  group.add(plane);

  const geo = new THREE.PlaneGeometry(DISK_OUTER * 2, DISK_OUTER * 2);
  // Stacked noise layers above and below the mid-plane give the disk volume.
  const smokes = [1, -1].flatMap((side) =>
    SMOKE_LAYERS.map(([height, weight], i) => {
      const m = new THREE.Mesh(
        geo,
        new THREE.ShaderMaterial({
          vertexShader: planeVert,
          fragmentShader: smokeFrag,
          defines: smokeDefines(spin),
          uniforms: {
            uTime: { value: 0 },
            uSpin: { value: spin },
            uFade: { value: 1 },
            uSide: { value: side },
            uSeed: { value: i * 3.7 },
            uWeight: { value: weight },
            uInner: { value: DISK_INNER + Math.abs(height) * 1.6 }, // rounded inner rim, not stacked stripes
          },
          transparent: true,
          premultipliedAlpha: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      m.position.z = height;
      m.renderOrder = side > 0 ? 1 : 3; // far half before the photon ring (2), near half after
      return m;
    }),
  );
  const lines = makeOrbitLines();
  const dust = makeDust(dustCount);
  dust.material.uniforms.uSpin!.value = spin;
  dust.material.uniforms.uPixelRatio!.value = pixelRatio;
  plane.add(...smokes, lines, dust);

  return {
    group,
    update(time: number, fade: number, worldScale: number) {
      for (const s of smokes) {
        s.material.uniforms.uTime!.value = time;
        s.material.uniforms.uFade!.value = fade;
      }
      const du = dust.material.uniforms;
      du.uTime!.value = time;
      du.uFade!.value = fade;
      du.uScale!.value = worldScale;
      lines.material.opacity = 0.11 * fade;
    },
  };
}
