import { expect, test } from "bun:test";
import { repel, springBack } from "../../src/scene/stars";
import { downgradeTo } from "../../src/SceneCanvas";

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
