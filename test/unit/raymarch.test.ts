import { expect, test } from "bun:test";
import { B_CRIT, nextBandRows, nextScale, paceBaseline, placement, projection, SCALE_LADDER, traceRay, type V3 } from "../../src/scene/raymarch/math";

const len = (v: V3) => Math.hypot(v[0], v[1], v[2]);
const angle = (a: V3, b: V3) => Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b)));
// A ray from far away along -z, offset by impact parameter b along +x.
const shoot = (b: number) => traceRay([b, 0, 40], [0, 0, -1], 400);

test("a radial-in ray is captured", () => {
  expect(traceRay([0, 0, 40], [0, 0, -1], 200).fate).toBe("captured");
  expect(traceRay([3, 5, 20], [-3, -5, -20], 200).fate).toBe("captured");
});

test("a far-miss ray escapes nearly straight (below the weak-field 2/b, which counts the path outside the sphere too)", () => {
  const r = shoot(15);
  expect(r.fate).toBe("escaped");
  const defl = angle([0, 0, -1], r.v);
  expect(defl).toBeLessThan(2 / 15);
  expect(defl).toBeGreaterThan(0.03);
});

test("a near-miss ray is deflected toward the hole, more than the weak-field estimate", () => {
  const r = shoot(4);
  expect(r.fate).toBe("escaped");
  expect(r.v[0]).toBeLessThan(0); // bent toward -x, where the hole is
  expect(angle([0, 0, -1], r.v)).toBeGreaterThan(2 / 4);
});

test("the capture edge sits at the critical impact parameter (shadow radius)", () => {
  expect(B_CRIT).toBeCloseTo(2.598, 3);
  expect(shoot(B_CRIT * 0.96).fate).toBe("captured");
  expect(shoot(B_CRIT * 1.04).fate).toBe("escaped");
});

test("a ray that never enters the bounding sphere skips integration", () => {
  const r = traceRay([60, 0, 40], [0, 0, -1], 200);
  expect(r.fate).toBe("escaped");
  expect(r.steps).toBe(0);
});

test("placement: landscape hole upper-right, portrait centred, upper and smaller", () => {
  expect(placement(1.6)).toEqual({ x: 0.74, y: 0.365, r: 0.12 });
  const p = placement(390 / 844);
  expect(p.x).toBe(0.5);
  expect(p.y).toBeLessThan(0.35);
  expect(p.r * 390).toBeLessThan(0.12 * 1280);
});

// Project a camera-space direction (x right, y up, z forward) back to viewport fractions.
function toScreen(pr: ReturnType<typeof projection>, d: V3) {
  const ndcX = d[0] / d[2] / pr.tanX + pr.shiftX;
  const ndcY = d[1] / d[2] / pr.tanY + pr.shiftY;
  return { x: (ndcX + 1) / 2, y: (1 - ndcY) / 2 };
}

test("projection puts the hole and its shadow edge where placement says, at any aspect", () => {
  for (const aspect of [1280 / 800, 1885 / 1398, 1920 / 1080, 390 / 844]) {
    const pr = projection(aspect, 40, 0);
    const want = placement(aspect);
    const c = toScreen(pr, [0, 0, 1]);
    expect(c.x).toBeCloseTo(want.x, 6);
    expect(c.y).toBeCloseTo(want.y, 6);
    const a = Math.asin(B_CRIT / 40); // shadow angular radius seen from distance 40
    const edge = toScreen(pr, [Math.sin(a), 0, Math.cos(a)]);
    expect(edge.x - c.x).toBeCloseTo(want.r, 6);
  }
});

test("projection: the dive eases the hole to the centre and widens the view", () => {
  const home = projection(1.6, 40, 0);
  const mid = projection(1.6, 40, 0.5);
  const end = projection(1.6, 40, 1);
  expect(Math.abs(mid.shiftX)).toBeLessThan(Math.abs(home.shiftX));
  expect(end.shiftX).toBe(0);
  expect(end.shiftY).toBe(0);
});

test("scale ladder: keep when fast, step down when slow, null at the bottom", () => {
  expect(SCALE_LADDER).toEqual([0.75, 0.6, 0.5, 0.4]);
  expect(nextScale(0.75, 45)).toBe(0.75);
  expect(nextScale(0.75, 30)).toBe(0.75);
  expect(nextScale(0.75, 27)).toBe(0.6);
  expect(nextScale(0.6, 27)).toBe(0.5);
  expect(nextScale(0.5, 29)).toBe(0.4);
  expect(nextScale(0.4, 20)).toBeNull();
  expect(nextScale(0.4, 31)).toBe(0.4);
  // Far too slow jumps rungs: pixel cost scales with scale^2.
  expect(nextScale(0.75, 5)).toBe(0.4);
  expect(nextScale(0.75, 15)).toBe(0.5);
});

test("band pacing: grows while frames stay at the fastest delta seen, shrinks once they drop, within bounds", () => {
  const vsync = 1000 / 120;
  expect(nextBandRows(16, vsync, vsync, 200)).toBe(20); // fits in a frame: grow
  expect(nextBandRows(16, vsync * 1.05, vsync, 200)).toBe(20);
  expect(nextBandRows(16, vsync * 1.3, vsync, 200)).toBe(16); // in between: hold
  expect(nextBandRows(16, vsync * 2, vsync, 200)).toBe(11); // a dropped frame: shrink
  expect(nextBandRows(190, vsync, vsync, 200)).toBe(200); // capped
  expect(nextBandRows(4, 500, vsync, 200)).toBe(4); // floor
  // Relative, not absolute: at 120 Hz a 16.7 ms frame is already a dropped frame.
  expect(nextBandRows(16, 16.7, vsync, 200)).toBeLessThan(16);
});

test("band pacing baseline: ignores partial intervals, and one short delta doesn't pin it", () => {
  expect(paceBaseline(Infinity, 2)).toBe(Infinity); // a partial interval after (re)start
  expect(paceBaseline(Infinity, 16.7)).toBe(16.7);
  // A catch-up frame of 5 ms, then a steady 60 Hz display: the baseline decays back and rows grow again.
  let min = paceBaseline(paceBaseline(Infinity, 16.7), 5);
  let rows = 16;
  for (let i = 0; i < 300; i++) {
    min = paceBaseline(min, 16.7);
    rows = nextBandRows(rows, 16.7, min, 200);
  }
  expect(min).toBeCloseTo(16.7, 6);
  expect(rows).toBe(200);
});
