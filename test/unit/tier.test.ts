import { test, expect } from "bun:test";
import { detectTier, readTierEnv, shouldDowngrade, TIER_CONFIG, type TierEnv } from "../../src/scene/tier";

const base: TierEnv = { webgl2: true, reducedMotion: false, renderer: "NVIDIA GeForce", touch: false, width: 1280, search: "" };
const d = (o: Partial<TierEnv>) => detectTier({ ...base, ...o });

test("plain desktop is high", () => expect(d({})).toBe("high"));
test("?tier override beats everything, even no webgl2", () => {
  expect(d({ webgl2: false, search: "?tier=high" })).toBe("high");
  expect(d({ reducedMotion: true, search: "?tier=low" })).toBe("low");
  expect(d({ search: "?tier=none" })).toBe("none");
  expect(d({ search: "?tier=still" })).toBe("still");
});
test("invalid ?tier is ignored", () => {
  expect(d({ search: "?tier=bogus" })).toBe("high");
  expect(d({ webgl2: false, search: "?tier=" })).toBe("none");
});
test("no webgl2 -> none, beats reducedMotion", () => expect(d({ webgl2: false, reducedMotion: true })).toBe("none"));
test("reducedMotion -> still, beats software renderer", () =>
  expect(d({ reducedMotion: true, renderer: "SwiftShader" })).toBe("still"));
test("software renderer -> low, case-insensitive", () => {
  for (const r of ["Google SwiftShader", "LLVMPIPE (x)", "Microsoft Basic Software Renderer"])
    expect(d({ renderer: r })).toBe("low");
});
test("null renderer is not low on that basis", () => expect(d({ renderer: null })).toBe("high"));
test("touch -> low", () => expect(d({ touch: true })).toBe("low"));
test("width boundary", () => {
  expect(d({ width: 767 })).toBe("low");
  expect(d({ width: 768 })).toBe("high");
});

test("shouldDowngrade", () => {
  expect(shouldDowngrade(Array(29).fill(100))).toBe(false);
  expect(shouldDowngrade(Array(30).fill(16.7))).toBe(false);
  expect(shouldDowngrade(Array(30).fill(25))).toBe(false); // 40 fps
  expect(shouldDowngrade(Array(30).fill(32))).toBe(false);
  expect(shouldDowngrade(Array(30).fill(34))).toBe(true);
});

test("TIER_CONFIG values", () => {
  expect(TIER_CONFIG).toEqual({
    high: { particles: 60000, spin: 1, bloom: "full", lensing: true, maxDpr: 2, animated: true, transitionMs: 1400 },
    low: { particles: 15000, spin: 0, bloom: "half", lensing: false, maxDpr: 1, animated: true, transitionMs: 1000 },
    still: { particles: 15000, spin: 0, bloom: "half", lensing: false, maxDpr: 1, animated: false, transitionMs: 0 },
  });
});

test("readTierEnv never throws under happy-dom", () => {
  const e = readTierEnv();
  expect(e.webgl2).toBe(false);
  expect(typeof e.reducedMotion).toBe("boolean");
  expect(typeof e.touch).toBe("boolean");
  expect(typeof e.width).toBe("number");
  expect(typeof e.search).toBe("string");
  expect(e.renderer).toBeNull();
});
