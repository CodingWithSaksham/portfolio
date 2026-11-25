import { useEffect, useRef } from "react";
import { createScene, type SceneHandle, type SceneState } from "./scene/blackhole";
import type { Tier } from "./scene/tier";

export function SceneCanvas({ tier, state }: { tier: Tier; state: SceneState }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    if (tier === "none" || !ref.current) return;
    const h = createScene(ref.current, tier);
    h.setState(latest.current);
    handle.current = h;
    return () => {
      h.dispose();
      handle.current = null;
    };
  }, [tier]);

  useEffect(() => {
    handle.current?.setState(state);
  }, [state]);

  if (tier === "none") return null;
  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
