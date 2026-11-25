// Pure TS mirrors of the overlay and post helpers (overlays.glsl.ts, post.ts) and the shard motion (shards.ts).
// Orbit radii are in r_s units (the trace shader's), as multiples of the shadow radius B_CRIT.
import { B_CRIT } from "./math";

export const ORBIT_COUNT = 12;
export const ORBIT_R0 = 2.7 * B_CRIT; // the reference's lines bunch up toward the outer edge
export const ORBIT_R1 = 4.2 * B_CRIT; // the outermost line reaches x ~ 0.25 of the viewport
export const SHARD_COUNT = 40;
export const GRAIN_FPS = 24;
export const POST_DPR_CAP = 1;

const TAU = Math.PI * 2;
const fract = (x: number) => x - Math.floor(x);
const hash21 = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Geometric ladder: spacing grows outward. */
export const orbitRadius = (k: number) => ORBIT_R0 * Math.pow(ORBIT_R1 / ORBIT_R0, k / (ORBIT_COUNT - 1));

export type OrbitStyle = "solid" | "dashed" | "dotted";
export const orbitStyle = (k: number): OrbitStyle => (k % 4 === 1 ? "dashed" : k % 4 === 3 ? "dotted" : "solid");

/** Rider angle on orbit k (rad): Keplerian-ish, inner faster. */
export const riderAngle = (k: number, t: number) => hash21(k, 3.3) * TAU + 4 * Math.pow(orbitRadius(k), -1.5) * t;

/** Scanline multiplier: only bright pixels, troughs darken by up to `amp`. `y` is the pixel row. */
export function scanline(y: number, lum: number, period: number, amp: number) {
  const wave = 0.5 + 0.5 * Math.cos((TAU * y) / period);
  return 1 - amp * smoothstep(0.25, 0.85, lum) * (1 - wave);
}

/** Additive grain in [-amp/2, amp/2]; frozen when not animated, new pattern GRAIN_FPS times a second. */
export function grain(x: number, y: number, t: number, animated: boolean, amp: number) {
  const f = animated ? Math.floor(t * GRAIN_FPS) : 0;
  return (hash21(x + f * 17, y + f * 31) - 0.5) * amp;
}

/** 1D value noise along ring radius, 0..1 (brushed concentric streaks). */
export function ringStreak(r: number) {
  const i = Math.floor(r);
  const u = smoothstep(0, 1, r - i);
  return hash21(i, 1.7) * (1 - u) + hash21(i + 1, 1.7) * u;
}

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
