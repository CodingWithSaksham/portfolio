// Pure TS mirrors of the ray-march maths (units: Schwarzschild radius r_s = 1). geodesic.glsl.ts embeds the same constants.

export type V3 = [number, number, number];

/** Critical impact parameter: rays aimed closer than this fall in, so it is the shadow's radius. */
export const B_CRIT = 1.5 * Math.sqrt(3);
/** Rays are integrated only inside this sphere; outside it space is treated as flat. */
export const R_MAX = 20;
/** Step size per unit radius: small near the photon sphere, large far away. */
export const STEP_K = 0.1;
export const STEP_MIN = 0.02;
export const STEP_MAX = 1.5;

export const stepSize = (r: number) => Math.min(Math.max(STEP_K * (r - 0.9), STEP_MIN), STEP_MAX);

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Photon bending as a Newtonian force: a = -1.5·h²·p/|p|⁵ reproduces the Schwarzschild orbit equation u'' + u = 1.5u². */
export function accel(p: V3, h2: number): V3 {
  const r2 = dot(p, p);
  const k = (-1.5 * h2) / (r2 * r2 * Math.sqrt(r2));
  return [p[0] * k, p[1] * k, p[2] * k];
}

/** One velocity-Verlet step. */
export function verletStep(p: V3, v: V3, h2: number, dt: number): { p: V3; v: V3 } {
  const a = accel(p, h2);
  const pn: V3 = [p[0] + v[0] * dt + 0.5 * a[0] * dt * dt, p[1] + v[1] * dt + 0.5 * a[1] * dt * dt, p[2] + v[2] * dt + 0.5 * a[2] * dt * dt];
  const an = accel(pn, h2);
  return { p: pn, v: [v[0] + 0.5 * (a[0] + an[0]) * dt, v[1] + 0.5 * (a[1] + an[1]) * dt, v[2] + 0.5 * (a[2] + an[2]) * dt] };
}

/** Distance along a unit ray to where it enters the sphere of radius R about the origin, or null if it misses. */
export function sphereEntry(o: V3, d: V3, R: number): number | null {
  const b = dot(o, d);
  const disc = b * b - (dot(o, o) - R * R);
  if (disc <= 0) return null;
  const t = -b - Math.sqrt(disc);
  return Math.max(t, 0);
}

export type Fate = "captured" | "escaped" | "budget";

/** Trace one ray from `origin` along `d`. Mirrors the shader loop without the disk. */
export function traceRay(origin: V3, d: V3, maxSteps: number): { fate: Fate; p: V3; v: V3; steps: number } {
  const n = Math.sqrt(dot(d, d));
  const dir: V3 = [d[0] / n, d[1] / n, d[2] / n];
  const t0 = sphereEntry(origin, dir, R_MAX);
  if (t0 === null) return { fate: "escaped", p: origin, v: dir, steps: 0 };
  let p: V3 = [origin[0] + dir[0] * t0, origin[1] + dir[1] * t0, origin[2] + dir[2] * t0];
  let v: V3 = [...dir];
  const hv = cross(p, v);
  const h2 = dot(hv, hv);
  for (let i = 0; i < maxSteps; i++) {
    const r = Math.sqrt(dot(p, p));
    if (r < 1) return { fate: "captured", p, v, steps: i };
    if (r > R_MAX && dot(p, v) > 0) return { fate: "escaped", p, v, steps: i };
    ({ p, v } = verletStep(p, v, h2, stepSize(r)));
  }
  return { fate: "budget", p, v, steps: maxSteps };
}

/** Where the hole (shadow centre) sits, as viewport fractions: x, y from the top-left, r = shadow radius / width. */
export function placement(aspect: number) {
  // Measured on the reference: the shadow circle's centre; the visible dark region's centroid is higher (~0.31) since the near disk hides its bottom.
  return aspect >= 1 ? { x: 0.74, y: 0.365, r: 0.12 } : { x: 0.5, y: 0.26, r: 0.2 };
}

/**
 * Off-centre pinhole: a camera-space ray is (ndc - shift) * tan, z = 1, with the hole on the axis.
 * `dist` is the home camera distance (sets the size); `dive` 0→1 eases the shift to centre and widens the view (fov 50°→100°, like diveValues).
 */
export function projection(aspect: number, dist: number, dive: number) {
  const f = placement(aspect);
  const widen = Math.tan(((50 + 50 * dive) * Math.PI) / 360) / Math.tan((50 * Math.PI) / 360);
  const tanX = (Math.tan(Math.asin(B_CRIT / dist)) / (2 * f.r)) * widen;
  const ease = 1 - dive;
  return { shiftX: (2 * f.x - 1) * ease, shiftY: (1 - 2 * f.y) * ease, tanX, tanY: tanX / aspect };
}

/**
 * Rows for the next band of a progressive still frame, from the last rAF delta. Relative to the fastest delta seen
 * (the display's frame interval): grow while frames still land on it, shrink once they drop. WebGL2 has no portable
 * GPU timer, so frame pacing stands in for the band's cost; `cap` keeps any one band small.
 */
export function nextBandRows(rows: number, deltaMs: number, minDeltaMs: number, cap: number): number {
  if (deltaMs <= minDeltaMs * 1.1) rows = Math.ceil(rows * 1.25);
  else if (deltaMs > minDeltaMs * 1.5) rows = Math.floor(rows * 0.7);
  return Math.min(Math.max(rows, 4), cap);
}

/**
 * Pacing baseline (the display's frame interval) after a rAF delta: the fastest seen, decaying up 1% a frame so one
 * catch-up frame or a refresh-rate switch doesn't pin it low. Deltas under 4 ms are partial intervals after a (re)start.
 */
export const paceBaseline = (minDeltaMs: number, deltaMs: number) =>
  deltaMs < 4 ? minDeltaMs : Math.min(minDeltaMs * 1.01, deltaMs);

/** Render-scale ladder for the animated tier. */
export const SCALE_LADDER = [0.75, 0.6, 0.5, 0.4] as const;
const TARGET_FPS = 30;

/** Next render scale after measuring `fps` at `scale`: the same when fast enough, a lower rung when slow (skipping rungs when far too slow), null when already at the bottom. */
export function nextScale(scale: number, fps: number): number | null {
  if (fps >= TARGET_FPS) return scale;
  const lower = SCALE_LADDER.filter((s) => s < scale);
  if (!lower.length) return null;
  const want = scale * Math.sqrt(fps / TARGET_FPS); // pixel cost ∝ scale²
  return lower.find((s) => s <= want) ?? lower[lower.length - 1]!;
}
