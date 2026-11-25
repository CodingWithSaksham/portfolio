import { useEffect, useRef } from "react";
import { createScene, type SceneHandle, type SceneState } from "./scene/blackhole";
import { nextScale, SCALE_LADDER } from "./scene/raymarch/math";
import { shouldDowngrade, TIER_CONFIG, type Tier } from "./scene/tier";

const PROBE_SAMPLES = 30; // shouldDowngrade's minimum
const PROBE_CAP_MS = 6000; // shortcut: below ~5 fps the cap ends the probe with < 30 samples and no downgrade; raise the cap if that matters
const PROBE_SKIP = 10; // first frames include shader compiles
const RUNG_MS = 1000; // each scale rung is judged on up to 1 s of frames, so a slow GPU reaches the bottom quickly
const RUNG_SKIP = 3; // frames after a scale change, while the target is reallocated

/** Tier to switch to after the frame-time probe: "low" only for an unforced, slow "high". */
export function downgradeTo(tier: Tier, forced: boolean, frameTimesMs: number[]): Tier {
  return tier === "high" && !forced && shouldDowngrade(frameTimesMs) ? "low" : tier;
}

/**
 * Frame-time probe: feed each rAF delta; returns the tier to use once it has seen enough, else null.
 * While slow (< 30 fps) it first walks the render-scale ladder through `setScale`; only at the bottom rung does
 * the 30-sample rule decide a downgrade to low (never when forced).
 */
export function createProbe(tier: Tier, forced: boolean, setScale: (s: number) => void = () => {}) {
  let deltas: number[] = [];
  let elapsed = 0;
  let frames = 0;
  let skip = PROBE_SKIP;
  let scale: number = TIER_CONFIG.high.startScale;
  return (d: number): Tier | null => {
    if (++frames > skip && d < 1000) {
      // d >= 1000 means the tab was hidden or stalled; not a frame-rate signal
      deltas.push(d);
      elapsed += d;
    }
    if (scale !== SCALE_LADDER[SCALE_LADDER.length - 1]) {
      if (deltas.length < PROBE_SAMPLES && elapsed < RUNG_MS) return null;
      const next = nextScale(scale, (1000 * deltas.length) / elapsed);
      if (next === scale) return tier;
      scale = next!; // never null above the bottom rung
      setScale(scale);
      deltas = [];
      elapsed = 0;
      frames = 0;
      skip = RUNG_SKIP;
      return null;
    }
    // Bottom rung. End on sample count so slow devices still reach shouldDowngrade's 30-sample minimum; the cap stops a stalling probe.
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
    // Forced high still walks the scale ladder; it just never downgrades.
    if (tier !== "high" || probed.current) return;
    const frame = createProbe(tier, forced, (s) => handle.current?.setScale(s));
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
