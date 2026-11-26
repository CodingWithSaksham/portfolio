import { describe, expect, test } from "bun:test";
import { filament, gasFrame, gasScreenY, keplerOmega, orbitCoord, phaseLayers, PHASE_PERIOD, planeCrossing, type V3 } from "../../src/scene/raymarch/math";

describe("keplerOmega", () => {
  test("falls as r^-1.5", () => {
    expect(keplerOmega(4) / keplerOmega(1)).toBeCloseTo(1 / 8, 10);
    expect(keplerOmega(9) / keplerOmega(1)).toBeCloseTo(1 / 27, 10);
  });
  test("inner gas turns faster than outer", () => {
    expect(keplerOmega(3)).toBeGreaterThan(keplerOmega(12));
  });
});

describe("orbitCoord", () => {
  test("inner gas advances faster through the noise", () => {
    const shift = (r: number) => Math.abs(orbitCoord(r, 0, 10) - orbitCoord(r, 0, 0));
    expect(shift(3)).toBeGreaterThan(shift(9));
  });
  test("a gas parcel keeps its noise coordinate while moving toward -phi (R1 vel = (z, 0, -x))", () => {
    const r = 5, phi = 0.3, tau = 2, dt = 0.5;
    const moved = phi - keplerOmega(r) * dt; // R1: at (x>0, z=0) vel = (0, 0, -1), so phi = atan2(z, x) decreases
    expect(orbitCoord(r, moved, tau + dt)).toBeCloseTo(orbitCoord(r, phi, tau), 12);
    expect(Math.atan2(-1e-3, r)).toBeLessThan(0);
  });
});

describe("phaseLayers", () => {
  const ts = Array.from({ length: 400 }, (_, i) => (i / 400) * 3 * PHASE_PERIOD - 7.3);
  test("weights sum to 1 and stay in [0,1]", () => {
    for (const t of ts) {
      const [a, b] = phaseLayers(t);
      expect(a.w + b.w).toBeCloseTo(1, 10);
      for (const w of [a.w, b.w]) expect(w >= 0 && w <= 1).toBe(true);
    }
  });
  test("a layer's weight is 0 when it resets (its seed changes)", () => {
    const eps = 1e-6;
    for (let k = -2; k <= 3; k++) {
      const tA = k * PHASE_PERIOD; // layer a resets on whole periods
      expect(phaseLayers(tA - eps)[0].seed).not.toBe(phaseLayers(tA + eps)[0].seed);
      expect(phaseLayers(tA)[0].w).toBeCloseTo(0, 6);
      const tB = (k + 0.5) * PHASE_PERIOD; // layer b half a period later
      expect(phaseLayers(tB - eps)[1].seed).not.toBe(phaseLayers(tB + eps)[1].seed);
      expect(phaseLayers(tB)[1].w).toBeCloseTo(0, 6);
    }
  });
  test("layer time advances with t (gas keeps turning one way) and stays bounded", () => {
    const [a0] = phaseLayers(10);
    const [a1] = phaseLayers(11);
    expect(a1.tau - a0.tau).toBeCloseTo(1, 10);
    for (const t of ts) for (const l of phaseLayers(t)) expect(Math.abs(l.tau)).toBeLessThanOrEqual(PHASE_PERIOD / 2 + 1e-9);
  });
  test("layer seeds match the GLSL: a = floor(u), b = floor(u + 0.5) + 0.5 (never equal)", () => {
    for (const t of ts) {
      const [a, b] = phaseLayers(t);
      expect(a.seed).toBe(Math.floor(t / PHASE_PERIOD));
      expect(b.seed).toBe(Math.floor(t / PHASE_PERIOD + 0.5) + 0.5);
    }
  });
  test("only one layer is live most of the time (cheap path)", () => {
    const both = ts.filter((t) => phaseLayers(t).every((l) => l.w > 0)).length;
    expect(both / ts.length).toBeLessThan(0.4);
  });
});

describe("filament", () => {
  test("0 below the threshold, 1 on the ridge", () => {
    expect(filament(0.0, 0.55, 0.3)).toBe(0); // far from the ridge
    expect(filament(1.0, 0.55, 0.3)).toBe(0);
    expect(filament(0.5, 0.55, 0.3)).toBe(1); // n = 0.5 is the ridge
  });
  test("stays in [0,1] and peaks at the ridge", () => {
    let prev = -1;
    for (let i = 0; i <= 500; i++) {
      const f = filament(i / 1000, 0.55, 0.3); // walking up to the ridge never darkens
      expect(f >= 0 && f <= 1).toBe(true);
      expect(f).toBeGreaterThanOrEqual(prev);
      prev = f;
    }
    expect(prev).toBe(1);
  });
  test("is symmetric about the ridge", () => {
    expect(filament(0.4, 0.5, 0.3)).toBeCloseTo(filament(0.6, 0.5, 0.3), 10);
  });
});

describe("gas strata frame (home camera)", () => {
  const cam: V3 = [0, 40 * Math.sin(0.3), 40 * Math.cos(0.3)];
  const f = gasFrame(cam);
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  test("up is unit, perpendicular to forward and un-rolled (no x), so strata follow the disk's major axis", () => {
    expect(dot(f.up, f.up)).toBeCloseTo(1, 10);
    expect(dot(f.fwd, f.fwd)).toBeCloseTo(1, 10);
    expect(dot(f.up, f.fwd)).toBeCloseTo(0, 10);
    expect(f.up[0]).toBeCloseTo(0, 12);
    expect(f.up[1]).toBeGreaterThan(0);
  });
  test("screen height is constant along every home-view ray, so thin strata stay sharp through the slab", () => {
    const d: V3 = [0.07, -0.31, -0.95];
    const at = (s: number): V3 => [cam[0] + d[0] * s, cam[1] + d[1] * s, cam[2] + d[2] * s];
    expect(gasScreenY(at(35), f)).toBeCloseTo(gasScreenY(at(45), f), 9);
  });
  test("is 0 at the hole and grows upward on screen", () => {
    expect(gasScreenY([0, 0, 0], f)).toBeCloseTo(0, 10);
    expect(gasScreenY([0, 1, 0], f)).toBeGreaterThan(0);
  });
});

describe("planeCrossing (arch streak key)", () => {
  test("is the same for every point along a straight ray, so the streaks don't alias between samples", () => {
    const o: V3 = [3, 0.4, -5];
    const d: V3 = [0.2, -0.5, -0.6];
    const at = (s: number): V3 => [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s];
    const [x0, z0] = planeCrossing(at(-0.3), d);
    for (const s of [0, 0.2, 0.7]) {
      const [x, z] = planeCrossing(at(s), d);
      expect(x).toBeCloseTo(x0, 10);
      expect(z).toBeCloseTo(z0, 10);
    }
  });
  test("lies on y = 0 and is p itself for a point on the plane", () => {
    const d: V3 = [0.1, -0.4, -0.9];
    const p: V3 = [2, 0, -4];
    expect(planeCrossing(p, d)).toEqual([2, -4]);
    const q: V3 = [p[0] - d[0], p[1] - d[1], p[2] - d[2]]; // one unit back along the ray
    const [x, z] = planeCrossing(q, d);
    expect(x).toBeCloseTo(2, 10);
    expect(z).toBeCloseTo(-4, 10);
  });
});
