import { useEffect, useRef } from "react";
import { createScene, type SceneHandle, type SceneState } from "./scene/blackhole";
import { shouldDowngrade, type Tier } from "./scene/tier";

const PROBE_SAMPLES = 30; // shouldDowngrade's minimum
const PROBE_CAP_MS = 6000; // shortcut: below ~5 fps the cap ends the probe with < 30 samples and no downgrade; raise the cap if that matters
const PROBE_SKIP = 10; // first frames include shader compiles

/** Tier to switch to after the frame-time probe: "low" only for an unforced, slow "high". */
export function downgradeTo(tier: Tier, forced: boolean, frameTimesMs: number[]): Tier {
  return tier === "high" && !forced && shouldDowngrade(frameTimesMs) ? "low" : tier;
}

/** Frame-time probe: feed each rAF delta; returns the tier to use once it has seen enough, else null. */
export function createProbe(tier: Tier, forced: boolean) {
  const deltas: number[] = [];
  let elapsed = 0;
  let frames = 0;
  return (d: number): Tier | null => {
    if (++frames > PROBE_SKIP && d < 1000) {
      // d >= 1000 means the tab was hidden or stalled; not a frame-rate signal
      deltas.push(d);
      elapsed += d;
    }
    // End on sample count so slow devices still reach shouldDowngrade's 30-sample minimum; the cap stops a stalling probe.
    if (deltas.length < PROBE_SAMPLES && elapsed < PROBE_CAP_MS) return null;
    return downgradeTo(tier, forced, deltas);
  };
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
    const frame = createProbe(tier, forced);
    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      const next = frame(last ? now - last : 0);
      last = now;
      if (!next) {
        raf = requestAnimationFrame(step);
        return;
      }
      probed.current = true;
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
