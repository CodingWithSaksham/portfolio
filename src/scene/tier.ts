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
  if (env.renderer && /swiftshader|llvmpipe|software/i.test(env.renderer)) return "low";
  if (env.touch || env.width < 768) return "low";
  return "high";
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
  return 1000 / avg < 45;
}

export const TIER_CONFIG: Record<
  Exclude<Tier, "none">,
  { particles: number; spin: number; bloom: "full" | "half"; lensing: boolean; maxDpr: number; animated: boolean; transitionMs: number }
> = {
  high: { particles: 60000, spin: 1, bloom: "full", lensing: true, maxDpr: 2, animated: true, transitionMs: 1400 },
  low: { particles: 15000, spin: 0.35, bloom: "half", lensing: false, maxDpr: 1, animated: true, transitionMs: 1000 },
  still: { particles: 15000, spin: 0, bloom: "half", lensing: false, maxDpr: 1, animated: false, transitionMs: 0 },
};
