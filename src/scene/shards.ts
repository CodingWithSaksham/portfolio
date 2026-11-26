import * as THREE from "three";
import { shardFade, shardState, SHARD_COUNT } from "./raymarch/overlay-math";

// Skinny irregular triangle in unit space (scaled by the shard's size, in CSS px).
const TRI = [
  [1.0, 0.0],
  [-0.55, 0.9],
  [-0.45, -0.75],
] as const;

/** A few dozen 3-6 px triangle shards scattered over the viewport, drawn in screen space (clip-space vertices, so the dive camera doesn't move them). */
export function createShards() {
  const pos = new Float32Array(SHARD_COUNT * 9); // x, y (CSS px from the top-left), alpha per vertex
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", attr);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform vec2 uRes;
      varying float vA;
      void main() {
        gl_Position = vec4(position.x / uRes.x * 2.0 - 1.0, 1.0 - position.y / uRes.y * 2.0, 0.0, 1.0);
        vA = position.z;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vA;
      void main() { gl_FragColor = vec4(vec3(0.95, 0.95, 0.98) * vA * uFade, vA * uFade); }
    `,
    transparent: true,
    premultipliedAlpha: true,
    side: THREE.DoubleSide, // screen-space winding is arbitrary
    depthTest: false,
    depthWrite: false,
  });
  const object = new THREE.Mesh(geo, mat);
  object.frustumCulled = false;
  object.renderOrder = 10;
  let sizeKey = "";

  return {
    object,
    /** `diskFade` is the traced layer's fade, so the shards leave with the disk in warp and dive. Static shards (animated = false) are rebuilt only on resize. */
    update(w: number, h: number, time: number, animated: boolean, diskFade: number) {
      const fade = shardFade(diskFade);
      mat.uniforms.uFade!.value = fade;
      object.visible = fade > 0.001;
      const key = `${w}x${h}`;
      if (!animated && key === sizeKey) return;
      sizeKey = key;
      mat.uniforms.uRes!.value.set(w, h);
      for (let i = 0; i < SHARD_COUNT; i++) {
        const s = shardState(i, time, animated);
        const cx = s.x * w;
        const cy = s.y * h;
        const c = Math.cos(s.rot);
        const sn = Math.sin(s.rot);
        for (let v = 0; v < 3; v++) {
          const lx = TRI[v]![0] * s.size * 0.5;
          const ly = TRI[v]![1] * s.size * 0.5 * s.squash;
          const o = i * 9 + v * 3;
          pos[o] = cx + lx * c - ly * sn;
          pos[o + 1] = cy + lx * sn + ly * c;
          pos[o + 2] = s.alpha;
        }
      }
      attr.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
