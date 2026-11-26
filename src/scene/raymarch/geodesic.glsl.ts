import { R_MAX, STEP_K, STEP_MAX, STEP_MIN } from "./math";

const f = (n: number) => n.toFixed(5);

/**
 * Ray stepping and capture (mirrors math.ts), with the disk and the y = 0 overlays sampled front to back along the bent path.
 * Needs: STEPS and SAMPLES defines; B_CRIT; diskHalfHeight, diskDensity, diskEmission (disk.glsl.ts);
 * overlayDiskCrossing, overlayGrid, starsBackground (overlays.glsl.ts); hash12.
 * Returns premultiplied colour and alpha.
 */
export const GEODESIC_GLSL = /* glsl */ `
  const float R_MAX = ${f(R_MAX)};

  vec3 bend(vec3 p, float h2) {
    float r2 = dot(p, p);
    return -1.5 * h2 * p / (r2 * r2 * sqrt(r2));
  }

  float stepSize(float r) {
    return clamp(${f(STEP_K)} * (r - 0.9), ${f(STEP_MIN)}, ${f(STEP_MAX)});
  }

  void over(inout vec3 col, inout float T, vec4 c) {
    col += T * c.rgb;
    T *= 1.0 - c.a;
  }

  // Orbit lines and riders stay visible over the gas they lens across: weighted toward full strength once gas has built up.
  void overLine(inout vec3 col, inout float T, vec4 c) {
    col += mix(T, 1.0, 0.6) * c.rgb;
    T *= 1.0 - c.a;
  }

  // Gas along the straight segment a→b (one geodesic step), split at the y = 0 crossing so the overlay lands in depth order.
  void sampleSegment(vec3 a, vec3 b, vec3 dir, float t, float jitter, inout vec3 col, inout float T, inout int budget) {
    float ya = a.y, yb = b.y;
    bool crosses = (ya > 0.0) != (yb > 0.0);
    float sCross = crosses ? ya / (ya - yb) : 2.0;
    // Evaluated once per segment, outside the sample loop: inlined there it is copied into every unrolled iteration.
    vec4 ov = vec4(0.0);
    if (crosses) ov = overlayDiskCrossing(mix(a, b, sCross), t);
    float H = diskHalfHeight(max(length(a.xz), length(b.xz)));
    float s0 = 0.0, s1 = 1.0;
    float dy = yb - ya;
    if (abs(dy) > 1e-6) {
      float u = (H - ya) / dy, w = (-H - ya) / dy;
      s0 = max(0.0, min(u, w));
      s1 = min(1.0, max(u, w));
    } else if (abs(ya) > H) {
      s1 = -1.0;
    }
    float segLen = length(b - a);
    if (s1 > s0 && budget > 0 && min(length(a.xz), length(b.xz)) < DISK_ROUT) {
      float inLen = segLen * (s1 - s0);
      float ds0 = 0.05 + 0.03 * length(mix(a, b, 0.5 * (s0 + s1)).xz);
      int n = clamp(int(ceil(inLen / ds0)), 1, 8);
      float ds = inLen / float(n);
      for (int k = 0; k < 8; k++) {
        if (k >= n || budget <= 0 || T < 0.02) break;
        float s = s0 + (s1 - s0) * (float(k) + jitter) / float(n);
        if (s > sCross) {
          overLine(col, T, ov);
          sCross = 2.0;
        }
        vec3 q = mix(a, b, s);
        float dens = diskDensity(q, t);
        budget--;
        if (dens < 1e-4) continue;
        col += T * diskEmission(q, dir, dens, t) * ds;
        T *= exp(-dens * KAPPA * ds);
      }
    }
    if (sCross <= 1.0) overLine(col, T, ov);
  }

  vec4 march(vec3 ro, vec3 rd, float t, float jitter) {
    vec3 col = vec3(0.0);
    float T = 1.0;
    // Enter the bounding sphere; rays that miss it see the (unbent) sky.
    float bq = dot(ro, rd);
    float disc = bq * bq - (dot(ro, ro) - R_MAX * R_MAX);
    if (disc <= 0.0) {
      vec3 s = starsBackground(rd);
      return vec4(s, max(s.r, max(s.g, s.b)));
    }
    vec3 p = ro + rd * max(-bq - sqrt(disc), 0.0);
    vec3 v = rd;
    vec3 hv = cross(p, v);
    float h2 = dot(hv, hv);
    int budget = SAMPLES;
    bool escaped = false;
    for (int i = 0; i < STEPS; i++) {
      float r = length(p);
      if (r < 1.0) break;
      if (r > R_MAX && dot(p, v) > 0.0) { escaped = true; break; }
      float dt = stepSize(r);
      vec3 a = bend(p, h2);
      vec3 pn = p + v * dt + 0.5 * a * dt * dt;
      v += 0.5 * (a + bend(pn, h2)) * dt;
      sampleSegment(p, pn, normalize(v), t, jitter, col, T, budget);
      p = pn;
      if (T < 0.02) break;
    }
    vec4 bg;
    if (escaped) {
      vec3 s = starsBackground(normalize(v));
      bg = vec4(s, max(s.r, max(s.g, s.b)));
    } else {
      // Captured, out of steps (still circling the photon sphere) or opaque: the shadow: dark maroon radial fill by impact parameter, with the sphere grid over it.
      float b = length(cross(ro, rd)) / B_CRIT;
      vec3 fill = mix(vec3(0.0033, 0.0021, 0.0027), vec3(0.0103, 0.0044, 0.0065), smoothstep(0.2, 1.0, b)); // #0b0709 → #1a0e13
      vec4 g = overlayGrid(ro, rd, true);
      bg = vec4(fill * (1.0 - g.a) + g.rgb, 1.0);
    }
    col += T * bg.rgb;
    float alpha = 1.0 - T * (1.0 - bg.a);
    vec4 shell = overlayGrid(ro, rd, false); // the faint grid shell sits in front of the gas
    if (!escaped) shell *= 1.0 - T; // not over the bare shadow (it has its own grid)
    return vec4(col * (1.0 - shell.a) + shell.rgb, alpha + shell.a * (1.0 - alpha));
  }
`;
