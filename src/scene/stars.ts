import * as THREE from "three";

type Vec = { x: number; y: number };
export type Pointer = { x: number; y: number; active: boolean };

const RADIUS_PX = 120;
const STRENGTH = 900; // px/s at the pointer
const SPRING_K = 5; // 1/s
const PARALLAX_PX = 14;

/** Push (px/s) on a star at `star` from a pointer at `p`, both in screen pixels. Zero at and beyond `radius`. */
export function repel(star: Vec, p: Vec, radius: number, strength: number): Vec {
  const dx = star.x - p.x;
  const dy = star.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d >= radius) return { x: 0, y: 0 };
  const f = strength * (1 - d / radius) ** 2;
  if (d < 1e-6) return { x: f, y: 0 }; // directly under the pointer: any direction will do
  return { x: (dx / d) * f, y: (dy / d) * f };
}

/** Exponential pull of an offset back to rest; stable for any dt, never overshoots. */
export function springBack(o: Vec, dt: number, k: number): Vec {
  const s = Math.exp(-k * dt);
  return { x: o.x * s, y: o.y * s };
}

const vert = /* glsl */ `
  attribute vec2 aOffset;
  attribute float seed;
  uniform float uTime;
  uniform vec2 uRes;
  uniform vec2 uParallax;
  uniform float uPixelRatio;
  varying float vAlpha;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    // Offsets are screen pixels (y down); shift after projection so they stay pixel-true at any depth.
    vec2 px = aOffset + uParallax * (0.4 + seed);
    gl_Position.xy += vec2(px.x, -px.y) * 2.0 / uRes * gl_Position.w;
    gl_PointSize = (1.0 + 1.8 * seed) * uPixelRatio;
    vAlpha = (0.45 + 0.4 * seed) * (0.7 + 0.3 * sin(uTime * (0.8 + 2.2 * seed) + seed * 40.0));
  }
`;

const frag = /* glsl */ `
  varying float vAlpha;
  void main() {
    float a = (1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5))) * vAlpha;
    gl_FragColor = vec4(vec3(0.85, 0.89, 1.0) * a, a);
  }
`;

export function createInteractiveStars(opts: { count: number; animated: boolean }) {
  const { count, animated } = opts;
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const offset = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    // Behind the hole (z = 0) and in front of the background shell (r >= 60): the horizon hides the ones at its centre.
    const z = -12 - Math.random() * 30;
    const half = (-z + 13) * Math.tan(THREE.MathUtils.degToRad(30)); // a bit wider than the 50 deg view, so wide screens are covered
    pos.set([(Math.random() * 2 - 1) * half * 2, (Math.random() * 2 - 1) * half, z], i * 3);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const offAttr = new THREE.BufferAttribute(offset, 2);
  offAttr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("aOffset", offAttr);
  const material = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      uParallax: { value: new THREE.Vector2() },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const object = new THREE.Points(g, material);
  object.frustumCulled = false; // offsets move points in the shader

  const v = new THREE.Vector3();
  const u = material.uniforms;
  let time = 0;

  return {
    object,
    update(dt: number, pointer: Pointer, camera: THREE.Camera) {
      if (!animated || !object.visible) return; // still tier: no motion, no interaction
      const w = window.innerWidth;
      const h = window.innerHeight;
      time += dt;
      u.uTime!.value = time;
      u.uRes!.value.set(w, h);
      const par = u.uParallax!.value as THREE.Vector2;
      const tx = pointer.active ? (0.5 - pointer.x / w) * PARALLAX_PX : 0;
      const ty = pointer.active ? (0.5 - pointer.y / h) * PARALLAX_PX : 0;
      const ease = 1 - Math.exp(-3 * dt);
      par.x += (tx - par.x) * ease;
      par.y += (ty - par.y) * ease;

      camera.updateMatrixWorld();
      for (let i = 0; i < count; i++) {
        let o = { x: offset[i * 2]!, y: offset[i * 2 + 1]! };
        if (pointer.active) {
          v.fromArray(pos, i * 3).project(camera);
          if (v.z < 1) {
            const f = repel({ x: ((v.x + 1) / 2) * w + o.x, y: ((1 - v.y) / 2) * h + o.y }, pointer, RADIUS_PX, STRENGTH);
            o = { x: o.x + f.x * dt, y: o.y + f.y * dt };
          }
        }
        o = springBack(o, dt, SPRING_K);
        offset[i * 2] = o.x;
        offset[i * 2 + 1] = o.y;
      }
      offAttr.needsUpdate = true;
    },
    setVisible(on: boolean) {
      object.visible = on;
    },
    dispose() {
      g.dispose();
      material.dispose();
    },
  };
}
