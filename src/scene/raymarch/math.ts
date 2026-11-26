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

// ---- Disk gas (R2): mirrors of disk.glsl.ts, which embeds these constants. t in seconds.

/** Angular speed at r = 1 (rad/s): inner gas at r = 3 laps in about a minute. */
export const OMEGA0 = 0.6;
/** Life of one noise phase layer (s). Two layers half a period apart cross-fade so the Keplerian shear never winds up. */
export const PHASE_PERIOD = 40;
/** Fraction of a layer's life spent cross-fading; outside it only one layer is evaluated. */
export const PHASE_XFADE = 0.3;

const smooth01 = (x: number) => {
  const c = Math.min(Math.max(x, 0), 1);
  return c * c * (3 - 2 * c);
};
const fract = (x: number) => x - Math.floor(x);

/** Keplerian angular speed, ω ∝ r^-1.5. */
export const keplerOmega = (r: number) => OMEGA0 * r ** -1.5;

/** Noise coordinate along the orbit, in turns: (φ + ω(r)·tau) / 2π. Fixed on a gas parcel, which moves toward -φ (R1 velocity). */
export const orbitCoord = (r: number, phi: number, tau: number) => (phi + keplerOmega(r) * tau) / (2 * Math.PI);

export interface PhaseLayer {
  /** Layer-local time in [-P/2, P/2]; the noise is sampled at orbit angle φ + ω(r)·tau. */
  tau: number;
  /** Blend weight; the two weights sum to 1. */
  w: number;
  /** Changes when the layer resets (at w = 0); offsets the noise so each life is a fresh pattern. */
  seed: number;
}

/** Two cross-fading phase layers (flow-map trick). Weights depend on t only, so the GLSL skip branch is uniform. */
export function phaseLayers(t: number): [PhaseLayer, PhaseLayer] {
  const u = t / PHASE_PERIOD;
  const layer = (v: number, w: number, seedOffset: number): PhaseLayer => ({ tau: (fract(v) - 0.5) * PHASE_PERIOD, w, seed: Math.floor(v) + seedOffset });
  const d = Math.abs(2 * fract(u) - 1); // 1 when layer a resets, 0 mid-life
  const wa = smooth01(0.5 + (0.5 - d) / PHASE_XFADE);
  return [layer(u, wa, 0), layer(u + 0.5, 1 - wa, 0.5)]; // +0.5 keeps b's seed distinct from a's
}

/** Ridged threshold remap of a [0,1] noise value: thin bright strands where n ≈ 0.5, dark gaps elsewhere. */
export function filament(n: number, threshold: number, width: number): number {
  const ridge = 1 - Math.abs(2 * n - 1);
  return smooth01((ridge - threshold) / width);
}

export interface GasFrame {
  cam: V3;
  up: V3;
  fwd: V3;
}

/** The gas strata frame: the home camera looking at the hole, with an un-rolled up vector so strata follow the disk's major axis. */
export function gasFrame(cam: V3): GasFrame {
  const n = Math.hypot(cam[0], cam[1], cam[2]);
  const fwd: V3 = [-cam[0] / n, -cam[1] / n, -cam[2] / n];
  const rn = Math.hypot(fwd[0], fwd[2]);
  const right: V3 = [-fwd[2] / rn, 0, fwd[0] / rn]; // fwd × world up
  return { cam, fwd, up: cross(right, fwd) };
}

/** Home-camera screen height of p (r_s at the hole's distance): constant along every home-view ray. */
export function gasScreenY(p: V3, f: GasFrame): number {
  const d: V3 = [p[0] - f.cam[0], p[1] - f.cam[1], p[2] - f.cam[2]];
  return (Math.hypot(...f.cam) * dot(d, f.up)) / dot(d, f.fwd);
}

/** Where the straight ray through p along dir crosses y = 0, as (x, z). Fixed along the ray: diskEmission keys the arch streaks to it. */
export function planeCrossing(p: V3, dir: V3): [number, number] {
  const s = p[1] / dir[1];
  return [p[0] - dir[0] * s, p[2] - dir[2] * s];
}
