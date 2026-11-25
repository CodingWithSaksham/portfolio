// Angular speed constant; the disk shader in blackhole.ts embeds the same value.
export const ORBIT_K = 1.6;

// Keplerian orbit: angular speed ∝ r^-1.5, so the inner disk runs faster. Mirrors the vertex shader.
export function orbitAngle(baseAngle: number, radius: number, time: number, spin: number): number {
  return baseAngle + (time * spin * ORBIT_K) / Math.pow(radius, 1.5);
}
