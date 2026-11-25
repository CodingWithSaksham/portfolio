import { expect, test } from "bun:test";
import { repel, springBack } from "../../src/scene/stars";

test("repel: no force outside the radius", () => {
  expect(repel({ x: 300, y: 100 }, { x: 100, y: 100 }, 120, 500)).toEqual({ x: 0, y: 0 });
  expect(repel({ x: 220, y: 100 }, { x: 100, y: 100 }, 120, 500)).toEqual({ x: 0, y: 0 });
});

test("repel: points away from the pointer and grows closer in", () => {
  const near = repel({ x: 130, y: 140 }, { x: 100, y: 100 }, 120, 500);
  expect(near.x).toBeGreaterThan(0);
  expect(near.y).toBeGreaterThan(0);
  expect(near.x / near.y).toBeCloseTo(30 / 40);
  const far = repel({ x: 190, y: 100 }, { x: 100, y: 100 }, 120, 500);
  expect(Math.hypot(near.x, near.y)).toBeGreaterThan(Math.hypot(far.x, far.y));
});

test("repel: finite at distance 0", () => {
  const f = repel({ x: 50, y: 50 }, { x: 50, y: 50 }, 120, 500);
  expect(Number.isFinite(f.x) && Number.isFinite(f.y)).toBe(true);
  expect(Math.hypot(f.x, f.y)).toBeCloseTo(500);
});

test("springBack decays toward 0 and never overshoots", () => {
  let o = { x: 40, y: -20 };
  for (let i = 0; i < 120; i++) {
    const n = springBack(o, 1 / 60, 5);
    expect(Math.abs(n.x)).toBeLessThan(Math.abs(o.x));
    expect(Math.sign(n.x)).toBe(1);
    o = n;
  }
  expect(Math.abs(o.x)).toBeLessThan(1);
  expect(springBack({ x: 3, y: 4 }, 0, 5)).toEqual({ x: 3, y: 4 });
});
