import type { Tier } from "./tier";

export type SceneState = "home" | "warp" | "dive";

export interface SceneHandle {
  setState(s: SceneState): void;
  dispose(): void;
}

declare global {
  interface Window {
    __scene: { frame: number; state: SceneState; progress: number; tier: Tier };
  }
}

const IDLE = { frame: 0, state: "home", progress: 1, tier: "none" } as const;
window.__scene = { ...IDLE };

// STUB: Task 4 replaces this with the real three.js scene.
export function createScene(_canvas: HTMLCanvasElement, tier: Exclude<Tier, "none">): SceneHandle {
  window.__scene = { frame: 0, state: "home", progress: 1, tier };
  return {
    setState(state) {
      window.__scene = { ...window.__scene, state, progress: 1 };
    },
    dispose() {
      window.__scene = { ...IDLE };
    },
  };
}
