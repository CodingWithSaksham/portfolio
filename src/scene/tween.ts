export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function tween(from: number, to: number, ms: number, ease: (t: number) => number = (t) => t) {
  let start: number | null = null;
  const p = (now: number) => {
    start ??= now;
    return ms <= 0 ? 1 : Math.min(1, Math.max(0, (now - start) / ms));
  };
  return {
    value: (now: number) => {
      const k = p(now);
      return k >= 1 ? to : from + (to - from) * ease(k);
    },
    done: (now: number) => p(now) >= 1,
  };
}
