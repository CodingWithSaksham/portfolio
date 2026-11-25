import type { SceneState } from "./scene/blackhole";

export type Section = "home" | "services" | "portfolio" | "clients";

const SECTIONS: readonly Section[] = ["services", "portfolio", "clients"];

export function sectionFromHash(hash: string): Section {
  const h = hash.replace(/^#/, "");
  return SECTIONS.find((s) => s === h) ?? "home";
}

export function sceneStateFor(section: Section): SceneState {
  return section === "home" ? "home" : section === "portfolio" ? "dive" : "warp";
}
