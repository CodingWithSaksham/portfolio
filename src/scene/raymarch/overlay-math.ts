// Pure TS mirrors of the overlay and post helpers (overlays.glsl.ts, post.ts) and the shard motion (shards.ts).
// Orbit radii are in r_s units (the trace shader's), as multiples of the shadow radius B_CRIT.
import { B_CRIT } from "./math";

export const ORBIT_COUNT = 12;
export const ORBIT_R0 = 2.7 * B_CRIT; // the reference's lines bunch up toward the outer edge
export const ORBIT_R1 = 3.9 * B_CRIT; // the outermost line reaches x ~ 0.25 of the viewport
export const SHARD_COUNT = 40;
export const GRAIN_FPS = 24;
export const POST_DPR_CAP = 1;

const TAU = Math.PI * 2;
const fract = (x: number) => x - Math.floor(x);
const hash21 = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);

/** Geometric ladder: spacing grows outward. */
export const orbitRadius = (k: number) => ORBIT_R0 * Math.pow(ORBIT_R1 / ORBIT_R0, k / (ORBIT_COUNT - 1));

export const SCAN_PERIOD = 3; // CSS px between scanlines
export const SCAN_AMP = 0.13;
export const GRAIN_AMP = 0.06;

/** Grain pattern index: a new one GRAIN_FPS times a second when animated, one frozen pattern otherwise (a still frame never changes). */
export const grainFrame = (time: number, animated: boolean) => (animated ? Math.floor(time * GRAIN_FPS) % 997 : 0);

/** Shard i at time t: x, y viewport fractions, size px, rot rad, squash 0.3..1 (3D flip look), alpha. Frozen unless animated. */
export function shardState(i: number, t: number, animated: boolean) {
  const tt = animated ? t : 0;
  const h = (n: number) => hash21(i + 1, n);
  const w = (h(5) - 0.5) * 0.5;
  const flip = 0.25 + h(6) * 0.5;
  return {
    x: h(1),
    y: h(2),
    size: 3 + h(3) * 3,
    rot: h(4) * TAU + w * tt,
    squash: 0.3 + 0.7 * Math.abs(Math.cos(h(7) * TAU + flip * tt)),
    alpha: 0.45 + 0.5 * h(8),
  };
}

/** Shards follow the disk: gone when it is (squared so they leave before the ring does). */
export const shardFade = (diskFade: number) => Math.min(1, Math.max(0, diskFade)) ** 2;

/** Resolution of the post chain (bloom, output): capped so a HiDPI iGPU doesn't run it at 4K. The final grade pass still runs at canvas size. */
export const postPixelRatio = (dpr: number, cap = POST_DPR_CAP) => Math.max(0.5, Math.min(dpr, cap));
