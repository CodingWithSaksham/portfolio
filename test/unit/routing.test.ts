import { expect, test } from "bun:test";
import { sceneStateFor, sectionFromHash } from "../../src/routing";

test("hash maps to section", () => {
  expect(sectionFromHash("#services")).toBe("services");
  expect(sectionFromHash("#portfolio")).toBe("portfolio");
  expect(sectionFromHash("#clients")).toBe("clients");
  expect(sectionFromHash("")).toBe("home");
  expect(sectionFromHash("#")).toBe("home");
  expect(sectionFromHash("#nope")).toBe("home");
});

test("section maps to scene state", () => {
  expect(sceneStateFor("home")).toBe("home");
  expect(sceneStateFor("services")).toBe("warp");
  expect(sceneStateFor("clients")).toBe("warp");
  expect(sceneStateFor("portfolio")).toBe("dive");
});
