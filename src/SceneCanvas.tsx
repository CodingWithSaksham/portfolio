import { useEffect, useRef } from "react";
import { createScene, type SceneHandle, type SceneState } from "./scene/blackhole";
import { shouldDowngrade, type Tier } from "./scene/tier";

const PROBE_MS = 2000;
const PROBE_SKIP = 10; // first frames include shader compiles

/** Tier to switch to after the frame-time probe: "low" only for an unforced, slow "high". */
export function downgradeTo(tier: Tier, forced: boolean, frameTimesMs: number[]): Tier {
  return tier === "high" && !forced && shouldDowngrade(frameTimesMs) ? "low" : tier;
}

export function SceneCanvas({
  tier,
  forced,
  state,
  particles,
  onDowngrade,
}: {
  tier: Tier;
  forced: boolean;
  state: SceneState;
  particles: boolean;
  onDowngrade: (t: Tier) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const latest = useRef({ state, particles });
  latest.current = { state, particles };
  const probed = useRef(false);

  useEffect(() => {
    if (tier === "none" || !ref.current) return;
    const h = createScene(ref.current, tier);
    h.setState(latest.current.state);
    h.setParticles(latest.current.particles);
    handle.current = h;
    return () => {
      h.dispose();
      handle.current = null;
    };
  }, [tier]);

  useEffect(() => {
    if (tier !== "high" || forced || probed.current) return;
    const deltas: number[] = [];
    let raf = 0;
    let last = 0;
    let elapsed = 0;
    let frames = 0;
    const step = (now: number) => {
      const d = last ? now - last : 0;
      last = now;
      if (++frames > PROBE_SKIP && d < 1000) {
        // d >= 1000 means the tab was hidden or stalled; not a frame-rate signal
        deltas.push(d);
        elapsed += d;
      }
      if (elapsed < PROBE_MS) {
        raf = requestAnimationFrame(step);
        return;
      }
      probed.current = true;
      const next = downgradeTo(tier, forced, deltas);
      if (next !== tier) onDowngrade(next);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [tier, forced, onDowngrade]);

  useEffect(() => {
    handle.current?.setState(state);
  }, [state]);

  useEffect(() => {
    handle.current?.setParticles(particles);
  }, [particles]);

  if (tier === "none") return null;
  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
