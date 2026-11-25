import { test, expect } from "bun:test";
import * as THREE from "three";
import { createScene, holePlacement } from "../../src/scene/blackhole";

const IDLE: Window["__scene"] = { frame: 0, state: "home", progress: 1, tier: "none", particles: false };

// happy-dom has no WebGL, like a browser whose context creation fails despite tier detection.
test("createScene without WebGL does not throw and keeps __scene usable", () => {
  const h = createScene(document.createElement("canvas"), "still");
  h.setState("warp");
  expect(window.__scene.state).toBe("warp");
  expect(window.__scene.progress).toBe(1);
  h.setParticles(true);
  expect(window.__scene.particles).toBe(true);
  h.setParticles(false);
  expect(window.__scene.particles).toBe(false);
  h.dispose();
  expect(window.__scene).toEqual(IDLE);
});

test("after dispose, setState, setParticles and a second dispose leave __scene alone", () => {
  const h = createScene(document.createElement("canvas"), "still");
  h.dispose();
  const newer = { frame: 7, state: "home" as const, progress: 1, tier: "high" as const, particles: false };
  window.__scene = { ...newer }; // a newer scene took over
  h.setState("dive");
  h.setParticles(true);
  h.dispose();
  expect(window.__scene).toEqual(newer);
});

// Project the placement back through a real camera and read it as viewport fractions.
function onScreen(aspect: number) {
  const cam = new THREE.PerspectiveCamera(50, aspect, 0.1, 400);
  cam.position.set(0, 0, 13);
  cam.updateMatrixWorld();
  const p = holePlacement(aspect, 50, 13);
  const c = new THREE.Vector3(p.x, p.y, 0).project(cam);
  const edge = new THREE.Vector3(p.x + p.scale, p.y, 0).project(cam);
  return { x: (c.x + 1) / 2, y: (1 - c.y) / 2, r: (edge.x - c.x) / 2 };
}

test("landscape: hole centre at 72% x, 37% y, horizon radius 12% of width", () => {
  for (const aspect of [1280 / 800, 1236 / 892, 1920 / 1080]) {
    const s = onScreen(aspect);
    expect(s.x).toBeCloseTo(0.72, 5);
    expect(s.y).toBeCloseTo(0.37, 5);
    expect(s.r).toBeCloseTo(0.12, 5);
  }
});

test("portrait: hole centred in the upper area, smaller, ring and glow fully on screen", () => {
  const aspect = 390 / 844;
  const s = onScreen(aspect);
  expect(s.x).toBeCloseTo(0.5, 5);
  expect(s.y).toBeLessThan(0.35);
  const glow = 1.6 * s.r; // outer glow radius, as a fraction of width
  expect(s.x - glow).toBeGreaterThan(0);
  expect(s.x + glow).toBeLessThan(1);
  expect(s.y - glow * aspect).toBeGreaterThan(0.08); // clear of the header
});
