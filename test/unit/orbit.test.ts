import { test, expect } from "bun:test";
import { orbitAngle } from "../../src/scene/orbit";

test("inner radius moves faster than outer", () => {
  const inner = orbitAngle(0, 2, 10, 1);
  const outer = orbitAngle(0, 8, 10, 1);
  expect(inner).toBeGreaterThan(outer);
  expect(outer).toBeGreaterThan(0);
});

test("spin 0 means no motion", () => {
  expect(orbitAngle(1.25, 3, 0, 0)).toBe(1.25);
  expect(orbitAngle(1.25, 3, 99, 0)).toBe(1.25);
});

test("Keplerian falloff: 4x radius is 8x slower", () => {
  const a = orbitAngle(0, 1, 5, 1);
  const b = orbitAngle(0, 4, 5, 1);
  expect(a / b).toBeCloseTo(8, 6);
});
