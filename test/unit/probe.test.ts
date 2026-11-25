import { expect, test } from "bun:test";
import { createProbe, downgradeTo } from "../../src/SceneCanvas";
import type { Tier } from "../../src/scene/tier";

const slow = Array(60).fill(33); // ~30 fps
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

/** Feeds frame deltas to a probe; returns its verdict and how many frames it took, or null if it never finished. */
function run(deltas: number[], tier: Tier = "high", forced = false) {
  const frame = createProbe(tier, forced);
  for (let i = 0; i < deltas.length; i++) {
    const r = frame(deltas[i]!);
    if (r) return { tier: r, frames: i + 1 };
  }
  return null;
}

const warmup = Array(10).fill(16); // skipped shader-compile frames

test("probe: sparse slow frames (30 x 100 ms, ~10 fps) still downgrade", () => {
  expect(run([...warmup, ...Array(30).fill(100)])).toEqual({ tier: "low", frames: 40 });
});

test("probe: very slow frames (5 fps) downgrade by the time cap", () => {
  expect(run([...warmup, ...Array(40).fill(200)])?.tier).toBe("low");
});

test("probe: fast frames keep high", () => {
  expect(run([...warmup, ...Array(200).fill(16)])?.tier).toBe("high");
});

test("probe: stalls (hidden tab) are not counted", () => {
  expect(run([...warmup, ...Array(40).fill(5000)])).toBeNull();
});
