import { test, expect } from "bun:test";
import { createScene } from "../../src/scene/blackhole";

const IDLE: Window["__scene"] = { frame: 0, state: "home", progress: 1, tier: "none", particles: false, traced: 0 };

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

test("a failed scene setup shows the prebaked still, and dispose clears it", () => {
  const root = document.documentElement;
  const h = createScene(document.createElement("canvas"), "high");
  expect(root.dataset.sceneStill).toBe("prebaked");
  expect(root.style.getPropertyValue("--still")).toContain("blackhole-still");
  h.dispose();
  expect(root.dataset.sceneStill).toBeUndefined();
  expect(root.style.getPropertyValue("--still")).toBe("");
});

test("after dispose, setState, setParticles and a second dispose leave __scene alone", () => {
  const h = createScene(document.createElement("canvas"), "still");
  h.dispose();
  const newer = { frame: 7, state: "home" as const, progress: 1, tier: "high" as const, particles: false, traced: 3 };
  window.__scene = { ...newer }; // a newer scene took over
  h.setState("dive");
  h.setParticles(true);
  h.setScale(0.4);
  h.dispose();
  expect(window.__scene).toEqual(newer);
});
