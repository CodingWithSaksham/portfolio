export type Tier = "high" | "low" | "still" | "none";

export interface TierEnv {
  webgl2: boolean;
  reducedMotion: boolean;
  renderer: string | null;
  touch: boolean;
  width: number;
  search: string;
}

const TIERS: readonly string[] = ["high", "low", "still", "none"];

export function detectTier(env: TierEnv): Tier {
  const o = new URLSearchParams(env.search).get("tier");
  if (o && TIERS.includes(o)) return o as Tier;
  if (!env.webgl2) return "none";
  if (env.reducedMotion) return "still";
  if (isSoftwareRenderer(env.renderer)) return "low";
  if (env.touch || env.width < 768) return "low";
  return "high";
}

export const isSoftwareRenderer = (name: string | null) => !!name && /swiftshader|llvmpipe|software/i.test(name);

/**
 * How a scene renders on this renderer. prebaked: a software renderer shows the prebaked still instead of ray tracing,
 * unless the tier is forced. gasLite: a software renderer on the animated tier (in practice a forced high) drops the heavy gas detail.
 */
export function renderPath(tier: Exclude<Tier, "none">, forced: boolean, software: boolean) {
  return { prebaked: software && !forced, gasLite: software && TIER_CONFIG[tier].animated };
}

export function readTierEnv(): TierEnv {
  let webgl2 = false;
  let renderer: string | null = null;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (gl) {
      webgl2 = true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {}
  const mq = (q: string) => {
    try {
      return window.matchMedia(q).matches;
    } catch {
      return false;
    }
  };
  return {
    webgl2,
    reducedMotion: mq("(prefers-reduced-motion: reduce)"),
    renderer,
    touch: mq("(pointer: coarse)"),
    width: window.innerWidth,
    search: location.search,
  };
}

export function shouldDowngrade(frameTimesMs: number[]): boolean {
  if (frameTimesMs.length < 30) return false;
  const avg = frameTimesMs.reduce((a, b) => a + b, 0) / frameTimesMs.length;
  return 1000 / avg < 30;
}

/**
 * animated: ray marching every frame (high) vs one progressive still frame (low, still).
 * startScale: traced resolution as a fraction of the viewport in CSS pixels. geodesicSteps / diskSamples: per-ray budgets.
 * Raster motion (interactive stars, transitions) is separate: everything but still moves.
 */
export const TIER_CONFIG: Record<
  Exclude<Tier, "none">,
  {
    particles: number;
    maxDpr: number;
    animated: boolean;
    startScale: number;
    geodesicSteps: number;
    diskSamples: number;
    transitionMs: number;
  }
> = {
  high: { particles: 60000, maxDpr: 2, animated: true, startScale: 0.75, geodesicSteps: 200, diskSamples: 64, transitionMs: 1400 },
  low: { particles: 15000, maxDpr: 1, animated: false, startScale: 1, geodesicSteps: 300, diskSamples: 128, transitionMs: 1000 },
  still: { particles: 15000, maxDpr: 1, animated: false, startScale: 1, geodesicSteps: 300, diskSamples: 128, transitionMs: 0 },
};
