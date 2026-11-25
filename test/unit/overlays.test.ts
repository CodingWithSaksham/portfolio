import { expect, test } from "bun:test";
import {
  GRAIN_FPS,
  grain,
  ORBIT_COUNT,
  orbitRadius,
  orbitStyle,
  postPixelRatio,
  riderAngle,
  ringStreak,
  scanline,
  SHARD_COUNT,
  shardFade,
  shardState,
} from "../../src/scene/raymarch/overlay-math";
import { B_CRIT } from "../../src/scene/raymarch/math";

test("orbit ladder: 12 lines, spacing grows outward, within the disk", () => {
  const r = Array.from({ length: ORBIT_COUNT }, (_, k) => orbitRadius(k));
  expect(r.length).toBe(12);
  expect(r[0]).toBeCloseTo(2.7 * B_CRIT, 5);
  expect(r[11]).toBeCloseTo(4.2 * B_CRIT, 5);
  for (let k = 2; k < 12; k++) expect(r[k]! - r[k - 1]!).toBeGreaterThan(r[k - 1]! - r[k - 2]!);
});

test("orbit styles mix solid, dashed and dotted", () => {
  const s = new Set(Array.from({ length: 12 }, (_, k) => orbitStyle(k)));
  expect(s.has("solid") && s.has("dashed") && s.has("dotted")).toBe(true);
});

test("riders: inner orbits move faster than outer, deterministic", () => {
  expect(riderAngle(3, 4)).toBe(riderAngle(3, 4));
  const d = (k: number) => Math.abs(riderAngle(k, 10) - riderAngle(k, 0));
  expect(d(1)).toBeGreaterThan(d(10));
});

test("scanline: bright troughs dimmed by up to amp, dark pixels untouched, periodic", () => {
  const amp = 0.12;
  expect(scanline(0.3, 0, 3, amp)).toBe(1);
  const vals = [0, 0.5, 1, 1.5, 2, 2.5].map((y) => scanline(y, 1, 3, amp));
  expect(Math.min(...vals)).toBeGreaterThanOrEqual(1 - amp - 1e-9);
  expect(Math.max(...vals)).toBeLessThanOrEqual(1 + 1e-9);
  expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(amp * 0.9);
  expect(scanline(0.7, 1, 3, amp)).toBeCloseTo(scanline(3.7, 1, 3, amp), 9);
});

test("grain: bounded, near zero-mean, frozen unless animated, steps at GRAIN_FPS", () => {
  const amp = 0.05;
  let sum = 0;
  for (let i = 0; i < 4000; i++) {
    const g = grain(i % 64, Math.floor(i / 64), 0.5, true, amp);
    expect(Math.abs(g)).toBeLessThanOrEqual(amp / 2 + 1e-9);
    sum += g;
  }
  expect(Math.abs(sum / 4000)).toBeLessThan(amp * 0.05);
  expect(grain(5, 9, 0.1, false, amp)).toBe(grain(5, 9, 7.7, false, amp));
  expect(grain(5, 9, 0.1, true, amp)).not.toBe(grain(5, 9, 0.5, true, amp));
  expect(grain(5, 9, 0.5 / GRAIN_FPS, true, amp)).toBe(grain(5, 9, 0.9 / GRAIN_FPS, true, amp));
});

test("ringStreak: deterministic, in [0,1]", () => {
  for (let i = 0; i < 200; i++) {
    const v = ringStreak(i * 0.37);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
    expect(v).toBe(ringStreak(i * 0.37));
  }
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
