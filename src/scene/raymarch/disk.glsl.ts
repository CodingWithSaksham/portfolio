import { OMEGA0, PHASE_PERIOD, PHASE_XFADE } from "./math";

const f = (n: number) => n.toFixed(5);

/**
 * Accretion disk gas, in the y = 0 plane (units r_s = 1). The gas orbits clockwise seen from +y, so screen-left approaches.
 * Contract used by geodesic.glsl.ts: DISK_RIN, DISK_ROUT, diskHalfHeight(r) (the slab the marcher samples inside),
 * diskDensity(p, t) and diskEmission(p, rayDir, density, t) (linear radiance per unit length, already scaled by density:
 * source function × KAPPA × density, so thick gas converges to the source colour). Needs KAPPA and uPixel from index.ts.
 * Mirrors in math.ts: OMEGA0, PHASE_PERIOD, PHASE_XFADE, phaseLayers, filament, gasFrame, gasScreenY, planeCrossing.
 */
export const DISK_GLSL = /* glsl */ `
  // The home camera's strata frame (math.ts gasFrame), set once: fixed, so the gas doesn't slide while the camera dives.
  uniform vec3 uGasCam;
  uniform vec3 uGasUp;
  uniform vec3 uGasFwd;

  const float DISK_RIN = 1.8; // inside the ISCO, so the lensed images reach the shadow edge as in the reference
  const float DISK_ROUT = 10.0;
  const float GAS_R0 = 2.6; // where the gas profiles are anchored
  const float OMEGA0 = ${f(OMEGA0)}; // rad/s at r = 1; omega = OMEGA0 * r^-1.5
  const float PHASE_PERIOD = ${f(PHASE_PERIOD)};
  const float PHASE_XFADE = ${f(PHASE_XFADE)};
  const float GAS_TAU = 6.28318530718;
  // The warm knot on the approaching (left) side: a soft glow that blends into the band, fixed in the lab frame, at about (0.42, 0.35) of the viewport.
  const vec3 KNOT_C = vec3(-6.1, 0.05, 2.3);

  float diskHalfHeight(float r) {
    return 0.15 + 0.13 * r; // covers the scale height plus the far-side plume lift
  }

  float gasHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  // Value noise in [0,1], periodic in y with an integer period, so the orbit angle has no seam.
  float gasNoise(vec3 x, float per) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float y0 = mod(i.y, per);
    float y1 = mod(i.y + 1.0, per);
    float a = mix(gasHash(vec3(i.x, y0, i.z)), gasHash(vec3(i.x + 1.0, y0, i.z)), f.x);
    float b = mix(gasHash(vec3(i.x, y1, i.z)), gasHash(vec3(i.x + 1.0, y1, i.z)), f.x);
    float c = mix(gasHash(vec3(i.x, y0, i.z + 1.0)), gasHash(vec3(i.x + 1.0, y0, i.z + 1.0)), f.x);
    float d = mix(gasHash(vec3(i.x, y1, i.z + 1.0)), gasHash(vec3(i.x + 1.0, y1, i.z + 1.0)), f.x);
    return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
  }

  // Ridged threshold remap (math.ts filament): 1 on the ridge n = 0.5, 0 below the threshold.
  float filament(float n, float threshold, float width) {
    return smoothstep(threshold, threshold + width, 1.0 - abs(2.0 * n - 1.0));
  }

  // Far-side plume weight (upper-right on screen: x > 0, z < 0), fixed in the lab frame.
  float gasPlume(float r, float phi) {
    float dphi = phi + 0.95;
    return exp(-dphi * dphi / 0.45) * smoothstep(3.2, 5.0, r) * (1.0 - smoothstep(8.0, 11.5, r));
  }

  // Home-camera screen height of p (math.ts gasScreenY). Constant along every home-view ray, so thin strata in it stay sharp
  // after integrating through the slab (thin y-sheets would smear: an 18 deg ray crosses them).
  float gasScreenY(vec3 p) {
    vec3 d = p - uGasCam;
    return length(uGasCam) * dot(d, uGasUp) / dot(d, uGasFwd);
  }

  float gasKnot(vec3 p) {
    vec3 d = (p - KNOT_C) / vec3(1.2, 0.3, 1.4);
    return exp(-dot(d, d));
  }

  // One phase layer of gas structure: clumps times thin strands stretched along the orbit, thin in screen height.
  // fineAmt fades the finest octave where it would alias (sub-pixel strata or rays that cross them: the lensed images).
  float gasLayer(float r, float phi, float sy, float tau, float seed, float far, float fineAmt) {
    float u = (phi + OMEGA0 * pow(r, -1.5) * tau) / GAS_TAU; // orbit coordinate in turns (the gas moves to -phi)
    float z = sy + seed * 3.17;
    float clump = smoothstep(0.42 - 0.06 * far, 0.78, gasNoise(vec3(r * 0.8, u * 16.0, z * 4.0), 16.0)); // smoke tufts with dark gaps, stretched along the orbit
    float w = max(smoothstep(4.2, 6.0, r), 0.5 * far * smoothstep(3.0, 4.5, r)); // where the strands show
    float edge = 1.0 - smoothstep(4.5, 8.5, r - 2.0 * (clump - 0.5)); // ragged outer edge: the clumps reach further out
    if (clump <= 0.0 || w < 0.01) return edge * clump; // skip the strand noise where it can't show (a software-GPU cost)
    float wide = filament(gasNoise(vec3(r * 1.2 + clump, u * 14.0, z * 5.0), 14.0), 0.45, 0.4);
    float fine = 0.0;
    if (fineAmt > 0.01) fine = fineAmt * filament(gasNoise(vec3(r * 2.6, u * 28.0, z * 20.0), 28.0), 0.62, 0.22);
    float strand = 0.5 * wide + 0.9 * fine * (0.15 + 0.85 * wide) + 0.35 * (1.0 - fineAmt) * wide; // smoke: fine strands only inside the wide ones
    return edge * clump * mix(1.0, 1.6 * strand, w);
  }

  float diskDensity(vec3 p, float t) {
    float r = length(p.xz);
    if (r < DISK_RIN || r > DISK_ROUT) return 0.0;
    // Thin dense inner annulus, its own smooth term: its lensed images are the crisp photon ring.
    float yi = p.y / (0.04 + 0.03 * r);
    float ring = 4.0 * smoothstep(DISK_RIN, DISK_RIN + 0.2, r) * (1.0 - smoothstep(2.6, 3.4, r)) * exp(-yi * yi * yi * yi);
    float knot = 0.3 * gasKnot(p); // smooth, so it reads as one glow rather than streaks
    float H = 0.03 + 0.03 * r;
    // Cheap reject before the atan and the noise (env < 1e-3 there): outside the gas radii, below it, or above the tallest plume.
    if (r < 3.0 || r > 9.5 || p.y < -1.7 * H || p.y > 0.2 + 3.4 * H) return ring + knot;
    float phi = atan(p.z, p.x);
    float pl = gasPlume(r, phi);
    // Scale height grows with r; the far side puffs up and lifts above the plane.
    float yc = 0.2 * pl;
    float v = (p.y - yc) / (H * (p.y > yc ? 1.0 + pl : 1.0));
    float env = exp(-v * v * v * v); // flat top, crisp edge
    env *= smoothstep(3.0, 4.2, r) * (1.0 - smoothstep(4.5, 9.5, r)); // the gas starts outside the ring annulus so the ring stays crisp
    if (env < 1e-3) return ring + knot;
    float sy = gasScreenY(p);
    float far = smoothstep(0.1, 0.7, -p.z / r);
    // Fine strata period is 1/20 r_s in screen height; fade them below ~2.5 px (lower render scales) and on the far side,
    // which is seen through bent rays that cross the strata (they alias into speckle there; diskEmission draws its streaks).
    float px = length(uGasCam) * uPixel;
    float fineAmt = (1.0 - smoothstep(0.02, 0.03, px)) * (1.0 - smoothstep(0.0, 0.3, far));

    // Two cross-fading phase layers (math.ts phaseLayers); the weights depend on t only, so the branches are uniform.
    float uA = t / PHASE_PERIOD;
    float d = abs(2.0 * fract(uA) - 1.0);
    float wA = smoothstep(0.0, 1.0, 0.5 + (0.5 - d) / PHASE_XFADE);
    float g = 0.0;
#ifdef GAS_LITE
    g = 0.3; // software renderers (forced ?tier= only): smooth gas; the noise code makes SwiftShader frames take seconds
#else
    if (wA > 0.0) g += wA * gasLayer(r, phi, sy, (fract(uA) - 0.5) * PHASE_PERIOD, floor(uA), far, fineAmt);
    if (wA < 1.0) g += (1.0 - wA) * gasLayer(r, phi, sy, (fract(uA + 0.5) - 0.5) * PHASE_PERIOD, floor(uA + 0.5) + 0.5, far, fineAmt);
#endif

    float inner = exp(-max(r - GAS_R0, 0.0) / 2.2);
    // The inner band stays near-opaque, the outer gas has dark gaps. Off the far side it reaches r ~ 6.5: the near band covers
    // the lower shadow down to the ring, and the bright band runs from the knot to the ring, as in the reference.
    // Half as far in the front-left quadrant, so the tail keeps dark gaps below the band.
    float f = p.z / r;
    float nearW = smoothstep(-0.2, 0.3, f) * (1.0 - 0.5 * smoothstep(0.35, 0.6, f) * (1.0 - smoothstep(0.7, 0.95, f)) * smoothstep(0.0, 0.3, -p.x / r));
    float reach = 2.2 * nearW + 0.6 * smoothstep(0.8, 0.95, f); // furthest straight in front of the hole
    float floorD = 0.5 * (1.0 + nearW) * (1.0 - smoothstep(4.0 + reach, 5.5 + 0.7 * reach, r)) * (1.0 - 0.8 * far);
    float nearThin = 1.0 - 0.5 * smoothstep(0.45, 0.9, p.z / r) * smoothstep(6.5, 9.0, r); // the comet tail: little outer gas in front
    return ring + knot + env * nearThin * (1.0 - 0.6 * pl) * (0.4 + 1.6 * inner) * (floorD + g); // the plume is tall but tenuous
  }

  vec3 diskEmission(vec3 p, vec3 rayDir, float density, float t) {
    float r = length(p.xz);
    // Linear colours (sRGB in comments).
    vec3 coolWhite = vec3(0.69, 0.71, 0.75); // #d8dbe0
    vec3 pinkWhite = vec3(0.79, 0.59, 0.65); // #e6c9d3
    vec3 blueGrey = vec3(0.37, 0.46, 0.51);  // #a3b4bd
    vec3 amber = vec3(0.25, 0.15, 0.07);     // #8a6a4a
    vec3 peach = vec3(1.0, 0.58, 0.36);      // #ffc8a2
    // Doppler: beta x 0.35, much softer than physical; in the reference only the hue and the knot give the approaching side away.
    float beta = 0.35 * sqrt(0.5 / r);
    vec3 vel = normalize(vec3(p.z, 0.0, -p.x));
    float g = sqrt(1.0 - beta * beta) / (1.0 - beta * dot(vel, -rayDir));
    vec3 c = mix(coolWhite, blueGrey, smoothstep(3.5, 9.0, r));
    c = mix(c, pinkWhite, 0.8 * smoothstep(1.0, 1.08, g) * (1.0 - smoothstep(4.0, 8.0, r))); // pink-white on the approaching inner gas
    // The far side (the lensed arch) reads blue-grey; the inner annulus, whose lensed images are the photon ring, pale pink-white.
    float ringW = 1.0 - smoothstep(3.0, 3.6, r);
    c = mix(c, blueGrey, 0.6 * smoothstep(0.1, 0.7, -p.z / r) * (1.0 - ringW));
    c = mix(c, vec3(0.71, 0.66, 0.69), 0.7 * ringW); // pale pink-white; the grade pass warms its lower-left
    // Amber dust: far side (z < 0), left (x < 0), outer.
    float am = smoothstep(0.25, 0.8, -p.z / r) * smoothstep(-0.3, 0.4, -p.x / r) * smoothstep(4.0, 7.0, r);
    c = mix(c, amber, 0.75 * am);
    float knot = gasKnot(p);
    c = mix(c, peach, 0.75 * knot);
    float x = max(r - GAS_R0, 0.0);
    float bright = (0.6 + 0.4 * exp(-x / 1.5)) * (1.0 + 1.0 * knot);
    // Fine concentric streaks in the lensed arch (far side, rays coming down onto it), keyed to where the ray crosses y = 0:
    // that point is fixed along the (locally straight) ray through the slab, so the streaks stay sharp with few samples.
    // Rays coming up (the squeezed image under the hole) get none: there the streaks would be sub-pixel and alias.
    float far = smoothstep(0.35, 0.85, -p.z / r) * smoothstep(3.2, 4.2, r); // the arch top; the ring annulus stays smooth
    float down = -rayDir.y; // > 0: the ray comes down onto the plane
#ifndef GAS_LITE
    if (far > 0.01 && down > 0.04) {
      vec2 xc = p.xz - rayDir.xz * (p.y / rayDir.y); // math.ts planeCrossing
      float uc = (atan(xc.y, xc.x) + 0.03 * t) / GAS_TAU; // slow drift along the orbit
      float st = filament(gasNoise(vec3(length(xc) * 12.0, uc * 6.0, 0.0), 6.0), 0.6, 0.25);
      bright *= mix(1.0, 0.8 + 0.5 * st, far * smoothstep(0.04, 0.12, down));
    }
#endif
    return c * KAPPA * density * bright * mix(1.0, g * g * g, 0.4);
  }
`;
