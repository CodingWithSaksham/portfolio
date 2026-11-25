import { test, expect } from "bun:test";
import { warpValues, diveValues, WARP_CRUISE } from "../../src/scene/transitions";

const steps = Array.from({ length: 21 }, (_, i) => i / 20);
const nonDecreasing = (xs: number[]) => xs.every((x, i) => i === 0 || x >= xs[i - 1]!);
const nonIncreasing = (xs: number[]) => xs.every((x, i) => i === 0 || x <= xs[i - 1]!);

test("warp endpoints: home look at 0, cruise at 1", () => {
  expect(warpValues(0)).toEqual({ uWarp: 0, diskFade: 1, streakLen: 0, speed: 0 });
  expect(warpValues(1)).toEqual({ uWarp: 1, diskFade: 0, streakLen: WARP_CRUISE.len, speed: WARP_CRUISE.speed });
});

test("warp fades are monotonic; streaks rush faster mid-transition than at cruise", () => {
  const v = steps.map(warpValues);
  expect(nonDecreasing(v.map((x) => x.uWarp))).toBe(true);
  expect(nonIncreasing(v.map((x) => x.diskFade))).toBe(true);
  expect(warpValues(0.5).speed).toBeGreaterThan(WARP_CRUISE.speed);
  expect(warpValues(0.5).streakLen).toBeGreaterThan(WARP_CRUISE.len);
});

test("dive endpoints: home camera at 0, inside the hole and black at 1", () => {
  const a = diveValues(0);
  expect(a.approach).toBe(0);
  expect(a.fov).toBe(50);
  expect(a.bloom).toBe(1);
  expect(a.black).toBe(0);
  expect(a.uWarp).toBe(0);
  const b = diveValues(1);
  expect(b.approach).toBe(1);
  expect(b.fov).toBe(100);
  expect(b.bloom).toBeGreaterThan(1);
  expect(b.black).toBe(1);
  expect(b.uWarp).toBeGreaterThan(0); // faint starfield stays on top of the black
  expect(b.uWarp).toBeLessThan(0.5);
});

test("dive values are monotonic", () => {
  const v = steps.map(diveValues);
  for (const k of ["approach", "fov", "bloom", "black", "uWarp"] as const) expect(nonDecreasing(v.map((x) => x[k]))).toBe(true);
});
