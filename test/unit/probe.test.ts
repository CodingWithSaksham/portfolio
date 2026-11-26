import { expect, test } from "bun:test";
import { createProbe, downgradeTo, gateOnTraced } from "../../src/SceneCanvas";
import type { Tier } from "../../src/scene/tier";

const slow = Array(60).fill(40); // 25 fps
const fast = Array(60).fill(16); // ~60 fps

test("downgradeTo: high and slow, not forced -> low", () => {
  expect(downgradeTo("high", false, slow)).toBe("low");
});

test("downgradeTo: keeps the tier when fast, forced, not high, or too few samples", () => {
  expect(downgradeTo("high", false, fast)).toBe("high");
  expect(downgradeTo("high", true, slow)).toBe("high");
  expect(downgradeTo("low", false, slow)).toBe("low");
  expect(downgradeTo("high", false, slow.slice(0, 10))).toBe("high");
});

/** Feeds frame deltas to a probe; returns its verdict, how many frames it took and the scales it set, or null if it never finished. */
function run(deltas: number[], tier: Tier = "high", forced = false) {
  const scales: number[] = [];
  const frame = createProbe(tier, forced, (s) => scales.push(s));
  for (let i = 0; i < deltas.length; i++) {
    const r = frame(deltas[i]!);
    if (r) return { tier: r, frames: i + 1, scales };
  }
  return null;
}

const warmup = Array(10).fill(16); // skipped first traced frames

test("probe: fast frames keep high at the start scale", () => {
  expect(run([...warmup, ...Array(200).fill(16)])).toEqual({ tier: "high", frames: 40, scales: [] });
});

test("probe: 25 fps steps the scale down rung by rung, then downgrades at the bottom", () => {
  const r = run([...warmup, ...Array(400).fill(40)]);
  expect(r?.scales).toEqual([0.6, 0.5, 0.4]);
  expect(r?.tier).toBe("low");
});

test("probe: recovering at a lower rung keeps high there", () => {
  // 25 fps at 0.75, then fast once the scale drops
  const r = run([...warmup, ...Array(25).fill(40), ...Array(200).fill(16)]);
  expect(r).toMatchObject({ tier: "high", scales: [0.6] });
});

test("probe: ~10 fps jumps straight to the bottom rung, then downgrades", () => {
  const r = run([...warmup, ...Array(100).fill(100)]);
  expect(r?.scales).toEqual([0.4]);
  expect(r?.tier).toBe("low");
});

test("probe: very slow frames (5 fps) still finish by the time caps", () => {
  expect(run([...warmup, ...Array(60).fill(200)])?.tier).toBe("low");
});

test("probe: forced high steps the scale but never downgrades", () => {
  const r = run([...warmup, ...Array(400).fill(40)], "high", true);
  expect(r).toMatchObject({ tier: "high", scales: [0.6, 0.5, 0.4] });
});

test("probe: an isolated stall (hidden tab: one long gap) is not counted", () => {
  expect(run([...warmup, ...Array(20).fill(16), 5000, ...Array(40).fill(16)])).toMatchObject({ tier: "high", scales: [] });
});

test("probe: consecutive traced frames of 1 s or more are a slow GPU, not a stall: down the ladder, then low", () => {
  expect(run([...warmup, ...Array(40).fill(1200)])).toMatchObject({ tier: "low", scales: [0.4] });
  expect(run([...warmup, ...Array(40).fill(1200)], "high", true)?.tier).toBe("high");
});

test("probe: under 5 fps the bottom rung hits its time cap with < 30 samples and still downgrades (not when forced)", () => {
  expect(run([...warmup, ...Array(60).fill(500)])?.tier).toBe("low");
  expect(run([...warmup, ...Array(60).fill(500)], "high", true)?.tier).toBe("high");
});

/** Feeds (delta, traced) pairs through the traced gate; returns the verdict and scales, or null if it never finished. */
function runGated(frames: [number, number][]) {
  const scales: number[] = [];
  const frame = gateOnTraced(createProbe("high", false, (s) => scales.push(s)));
  for (const [d, t] of frames) {
    const r = frame(d, t);
    if (r) return { tier: r, scales };
  }
  return null;
}

test("probe gate: fast frames with no trace (compiling, display faded out) are never judged", () => {
  expect(runGated(Array.from({ length: 400 }, () => [16, 0]))).toBeNull();
});

test("probe gate: a slow GPU is judged on traced frames only, not on the fast raster-only ones before them", () => {
  const raster: [number, number][] = Array.from({ length: 60 }, () => [16, 0]);
  const traced: [number, number][] = Array.from({ length: 400 }, (_, i) => [40, i + 1]);
  expect(runGated([...raster, ...traced])).toEqual({ tier: "low", scales: [0.6, 0.5, 0.4] });
});

test("probe gate: a traced counter reset (new scene) does not stall the probe", () => {
  const before: [number, number][] = Array.from({ length: 5 }, (_, i) => [16, 50 + i]);
  const after: [number, number][] = Array.from({ length: 400 }, (_, i) => [40, i + 1]);
  expect(runGated([...before, [16, 0], ...after])?.tier).toBe("low");
});
