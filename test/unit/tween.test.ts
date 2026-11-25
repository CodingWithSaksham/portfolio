import { test, expect } from "bun:test";
import { easeInOutCubic, tween } from "../../src/scene/tween";

const lin = (t: number) => t;

test("start is latched at first call", () => {
  const t = tween(0, 10, 100, lin);
  expect(t.value(1000)).toBe(0);
  expect(t.value(1050)).toBe(5);
  expect(t.done(1050)).toBe(false);
});

test("clamped after the end", () => {
  const t = tween(0, 10, 100, lin);
  t.value(0);
  expect(t.value(500)).toBe(10);
  expect(t.done(500)).toBe(true);
  expect(t.done(100)).toBe(true);
});

test("ms <= 0 gives `to` immediately", () => {
  for (const ms of [0, -5]) {
    const t = tween(3, 9, ms);
    expect(t.value(42)).toBe(9);
    expect(t.done(42)).toBe(true);
  }
});

test("easeInOutCubic endpoints, midpoint, monotonic", () => {
  expect(easeInOutCubic(0)).toBe(0);
  expect(easeInOutCubic(0.5)).toBe(0.5);
  expect(easeInOutCubic(1)).toBe(1);
  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const v = easeInOutCubic(i / 100);
    expect(v).toBeGreaterThanOrEqual(prev);
    prev = v;
  }
});
