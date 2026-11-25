import { test, expect } from "bun:test";
import { smokeDefines } from "../../src/scene/disk";

test("spin 0 compiles the single-sample static smoke; any spin keeps the flow cross-fade", () => {
  expect(smokeDefines(0)).toEqual({ STATIC_SMOKE: "" });
  expect(smokeDefines(1)).toEqual({});
  expect(smokeDefines(0.35)).toEqual({});
});
