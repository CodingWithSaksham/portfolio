import { expect, test } from "bun:test";
import {
  GRAIN_AMP,
  GRAIN_FPS,
  grainFrame,
  ORBIT_COUNT,
  orbitRadius,
  postPixelRatio,
  SCAN_AMP,
  SCAN_PERIOD,
  SHARD_COUNT,
  shardFade,
  shardState,
} from "../../src/scene/raymarch/overlay-math";
import { B_CRIT } from "../../src/scene/raymarch/math";

test("orbit ladder: 12 lines, spacing grows outward, within the disk", () => {
  const r = Array.from({ length: ORBIT_COUNT }, (_, k) => orbitRadius(k));
  expect(r.length).toBe(12);
  expect(r[0]).toBeCloseTo(2.7 * B_CRIT, 5);
  expect(r[11]).toBeCloseTo(3.9 * B_CRIT, 5);
  for (let k = 2; k < 12; k++) expect(r[k]! - r[k - 1]!).toBeGreaterThan(r[k - 1]! - r[k - 2]!);
});

test("scanlines are a 2-3 px period; grain is frozen unless animated and steps at GRAIN_FPS", () => {
  expect(SCAN_PERIOD).toBeGreaterThanOrEqual(2);
  expect(SCAN_PERIOD).toBeLessThanOrEqual(3);
  expect(SCAN_AMP).toBeLessThan(0.2);
  expect(GRAIN_AMP).toBeLessThan(0.1);
  expect(grainFrame(0.1, false)).toBe(0);
  expect(grainFrame(123.4, false)).toBe(0);
  expect(grainFrame(0.1, true)).not.toBe(grainFrame(0.5, true));
  expect(grainFrame(0.5 / GRAIN_FPS, true)).toBe(grainFrame(0.9 / GRAIN_FPS, true));
});

test("shards: a few dozen, 3-6 px, tumble only when animated, slow", () => {
  expect(SHARD_COUNT).toBeGreaterThanOrEqual(24);
  expect(SHARD_COUNT).toBeLessThanOrEqual(60);
  for (let i = 0; i < SHARD_COUNT; i++) {
    const a = shardState(i, 0, true);
    expect(a.size).toBeGreaterThanOrEqual(3);
    expect(a.size).toBeLessThanOrEqual(6);
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x).toBeLessThanOrEqual(1);
    expect(shardState(i, 5, false)).toEqual(a);
  }
  expect(shardState(2, 5, true).rot).not.toBe(shardState(2, 0, true).rot);
  expect(shardState(2, 5, true).squash).toBeGreaterThan(0.2);
  for (let i = 0; i < SHARD_COUNT; i++) expect(Math.abs(shardState(i, 10, true).rot - shardState(i, 0, true).rot)).toBeLessThan(Math.PI);
});

test("shards fade with the disk: invisible when the disk is", () => {
  expect(shardFade(1)).toBe(1);
  expect(shardFade(0)).toBe(0);
  expect(shardFade(0.5)).toBeLessThan(0.5);
  expect(shardFade(-1)).toBe(0);
  expect(shardFade(2)).toBe(1);
});

test("post resolution cap: never above the cap, never below 0.5", () => {
  expect(postPixelRatio(2)).toBe(1);
  expect(postPixelRatio(1)).toBe(1);
  expect(postPixelRatio(3, 1.5)).toBe(1.5);
  expect(postPixelRatio(0.25)).toBe(0.5);
});
