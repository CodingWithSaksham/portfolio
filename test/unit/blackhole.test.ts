import { test, expect } from "bun:test";
import { createScene } from "../../src/scene/blackhole";

// happy-dom has no WebGL, like a browser whose context creation fails despite tier detection.
test("createScene without WebGL does not throw and keeps __scene usable", () => {
  const h = createScene(document.createElement("canvas"), "still");
  h.setState("warp");
  expect(window.__scene.state).toBe("warp");
  expect(window.__scene.progress).toBe(1);
  h.dispose();
  expect(window.__scene).toEqual({ frame: 0, state: "home", progress: 1, tier: "none", particles: false });
});

test("after dispose, setState and a second dispose leave __scene alone", () => {
  const h = createScene(document.createElement("canvas"), "still");
  h.dispose();
  window.__scene = { frame: 7, state: "home", progress: 1, tier: "high", particles: true }; // a newer scene took over
  h.setState("dive");
  h.dispose();
  expect(window.__scene).toEqual({ frame: 7, state: "home", progress: 1, tier: "high", particles: true });
});
