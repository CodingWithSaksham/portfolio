import { ORBIT_COUNT, ORBIT_R0, ORBIT_R1 } from "./overlay-math";

const f = (n: number) => n.toFixed(5);

/**
 * Stylised layers drawn inside the ray march so they lens (mirrors overlay-math.ts).
 * Uniforms used: uCamPos, uCamBasis (columns right, up, forward), uPixel (radians per traced pixel), uStarPixel (uPixel of the home view, so stars hold still in the dive). Helpers: hash12. Constants: B_CRIT, DISK_RIN, DISK_ROUT.
 * - overlayDiskCrossing(p, t): where a bent ray crosses y = 0 at p: 12 orbit lines, riders and dust; premultiplied rgba, composited in depth order with the gas.
 * - overlayGrid(rayPos, rayDir, captured): rayPos/rayDir are the straight camera ray. captured: the grid on the shadow sphere (premultiplied, composited over the fill);
 *   not captured: the faint shell in front of the gas (composited over everything).
 * - starsBackground(dir): sky radiance along the escaped (bent) direction; transparent elsewhere so the CSS nebula shows.
 * Colours are linear, before the soft tone curve.
 */
export const OVERLAYS_GLSL = /* glsl */ `
  const float OV_PI = 3.14159265;
  const float OV_TAU = 6.2831853;
  const float ORBIT_N = ${ORBIT_COUNT}.0;
  const float ORBIT_R0 = ${f(ORBIT_R0)};
  const float ORBIT_R1 = ${f(ORBIT_R1)};
  const float GRID_MERIDIANS = 10.0;
  const float GRID_PARALLELS = 8.0;
  const float GRID_TILT = -0.22; // pole tilt toward the viewer: slightly away keeps the parallels as flat as the reference's
  const float DUST_CELL = 0.2;

  // Screen-space offset in traced pixels of world point q from point c, seen from the camera.
  vec2 ovPixelOffset(vec3 q, vec3 c) {
    vec3 d = q - c;
    float px = distance(uCamPos, c) * uPixel;
    return vec2(dot(d, uCamBasis[0]), dot(d, uCamBasis[1])) / px;
  }

  vec4 overlayDiskCrossing(vec3 p, float t) {
    float r = length(p.xz);
    if ((r < ORBIT_R0 * 0.93 || r > ORBIT_R1 * 1.07) && (r < DISK_RIN || r > DISK_ROUT)) return vec4(0.0);
    float phi = atan(p.z, p.x);
    vec3 d = p - uCamPos;
    float dl = length(d);
    d /= dl;
    vec2 h = normalize(d.xz + 1e-6);
    vec2 rh = p.xz / max(r, 1e-4);
    float c = dot(rh, h);
    // radial pixel footprint at this point (the plane is seen at a grazing angle)
    float fp = dl * uPixel * sqrt(c * c / max(d.y * d.y, 0.04) + (1.0 - c * c));
    float nearHalf = 1.0 - 0.8 * smoothstep(0.1, 0.7, c); // c > 0: behind the hole; the lensed far halves stay faint

    vec4 res = vec4(0.0);
    if (r > ORBIT_R0 * 0.93 && r < ORBIT_R1 * 1.07) {
      float lr = log(ORBIT_R1 / ORBIT_R0);
      float k = clamp(floor(log(r / ORBIT_R0) / lr * (ORBIT_N - 1.0) + 0.5), 0.0, ORBIT_N - 1.0);
      float rk = ORBIT_R0 * exp(lr * k / (ORBIT_N - 1.0));
      float line = 1.0 - smoothstep(0.35, 1.1, abs(r - rk) / fp);
      float km = mod(k, 4.0);
      float ph = phi / OV_TAU + hash12(vec2(k, 9.1));
      float mask = 1.0;
      if (km == 1.0) mask = step(fract(ph * rk * 3.0), 0.7); // dashed
      if (km == 3.0) mask = step(fract(ph * rk * 9.0), 0.25); // dotted
      float a = (0.028 - 0.01 * k / (ORBIT_N - 1.0)) * nearHalf * line * mask;
      vec3 col = vec3(0.86, 0.9, 1.0);
#ifndef GAS_LITE // software renderers on the animated tier: no riders or dust (their code makes SwiftShader frames take seconds)
      if (mod(k, 2.0) > 0.5) { // riders on the odd lines, Keplerian
        float ang = hash12(vec2(k, 3.3)) * OV_TAU + 4.0 * pow(rk, -1.5) * t;
        for (int j = 0; j < 2; j++) {
          float aj = ang + float(j) * OV_PI;
          vec3 rc = vec3(rk * cos(aj), 0.0, rk * sin(aj));
          vec2 o = ovPixelOffset(p, rc); // round on screen, whatever the viewing angle
          float dotI = exp(-dot(o, o) / 2.2);
          a = max(a, 0.8 * nearHalf * dotI);
          col = mix(col, vec3(1.0), dotI);
        }
      }
#endif
      res = vec4(col * a, a);
    }

#ifndef GAS_LITE
    // dust: tiny bright points riding the gas, one candidate per polar cell, rotating with the Keplerian rate
    if (r > DISK_RIN && r < DISK_ROUT) {
      float ir = floor(r / DUST_CELL);
      float rc = (ir + 0.5) * DUST_CELL;
      float nA = floor(OV_TAU * rc / DUST_CELL);
      float om = 4.0 * pow(rc, -1.5);
      float cu = (phi - om * t) / OV_TAU * nA;
      float iu = floor(cu);
      vec2 id = vec2(ir, mod(iu, nA));
      float hh = hash12(id + 3.7);
      if (hh < 0.18) {
        float rr = (ir + 0.15 + 0.7 * hash12(id + 11.3)) * DUST_CELL;
        float aa = (iu + 0.15 + 0.7 * hash12(id + 23.9)) / nA * OV_TAU + om * t;
        vec2 o = ovPixelOffset(p, vec3(rr * cos(aa), 0.0, rr * sin(aa)));
        float fade = smoothstep(DISK_RIN, DISK_RIN + 0.8, r) * (1.0 - smoothstep(DISK_ROUT * 0.55, DISK_ROUT * 0.9, r));
        float a = (0.3 + 2.0 * hh) * nearHalf * exp(-dot(o, o) / 1.1) * fade;
        a = min(a, 0.95);
        res.rgb += vec3(1.0, 0.95, 0.92) * a * (1.0 - res.a);
        res.a += a * (1.0 - res.a);
      }
    }
#endif
    return res;
  }

  // Grid line coverage 0..1 on a sphere of radius R at unit normal n; fp = world length of one pixel on the surface.
  float ovGridLines(vec3 n, float R, float fp) {
    vec3 A = normalize(vec3(0.0, cos(GRID_TILT), sin(GRID_TILT)));
    vec3 e1 = normalize(cross(A, vec3(1.0, 0.0, 0.0)));
    vec3 e2 = cross(A, e1);
    float lon = atan(dot(n, e2), dot(n, e1));
    float lat = asin(clamp(dot(n, A), -1.0, 1.0));
    float u = lon / OV_TAU * GRID_MERIDIANS;
    float v = (lat / OV_PI + 0.5) * GRID_PARALLELS;
    float cl = max(cos(lat), 0.12);
    float gu = GRID_MERIDIANS / (OV_TAU * R * cl), gv = GRID_PARALLELS / (OV_PI * R);
    float du = abs(fract(u + 0.5) - 0.5), dv = abs(fract(v + 0.5) - 0.5);
    float dd = abs(fract(u - v + 0.5) - 0.5); // the reference grid is triangulated: faint diagonals
    float lu = (1.0 - smoothstep(0.4, 1.2, du / (gu * fp))) * smoothstep(0.1, 0.35, cl); // meridians converge at the pole
    float lv = 1.0 - smoothstep(0.4, 1.2, dv / (gv * fp));
    float ld = 1.0 - smoothstep(0.4, 1.2, dd / (length(vec2(gu, gv)) * fp));
    return max(max(lu, lv), ld * 0.4);
  }

  bool ovSphere(vec3 ro, vec3 rd, float R, out float t) {
    float b = dot(ro, rd), disc = b * b - dot(ro, ro) + R * R;
    if (disc < 0.0) return false;
    t = -b - sqrt(disc);
    return t > 0.0;
  }

  vec4 overlayGrid(vec3 rayPos, vec3 rayDir, bool captured) {
    const vec3 COL = vec3(0.34, 0.33, 0.45); // grey-violet
    float R = captured ? B_CRIT * 0.97 : B_CRIT * 1.2;
    float t;
    if (!ovSphere(rayPos, rayDir, R, t)) return vec4(0.0);
    vec3 hp = rayPos + rayDir * t;
    vec3 n = hp / R;
    float ndv = max(dot(n, -rayDir), 0.0);
    float fp = t * uPixel / sqrt(max(ndv, 0.2));
    float low = 1.0 - smoothstep(-0.7, 0.1, dot(n, uCamBasis[1])); // brighter toward the lower rim
    float rim = pow(1.0 - ndv, 2.0);
    float a = ovGridLines(n, R, fp);
    a *= captured ? 0.2 + 0.3 * rim * low : (0.07 + 0.2 * low) * smoothstep(0.0, 0.3, ndv);
    return vec4(COL * a, a);
  }

  // Sparse lensed stars: ~48 px cells on a cube-mapped sky, 6% occupied.
  vec3 starsBackground(vec3 dir) {
    vec3 a = abs(dir);
    vec2 q;
    float face;
    if (a.x > a.y && a.x > a.z) { q = dir.yz / a.x; face = dir.x > 0.0 ? 0.0 : 1.0; }
    else if (a.y > a.z) { q = dir.xz / a.y; face = dir.y > 0.0 ? 2.0 : 3.0; }
    else { q = dir.xy / a.z; face = dir.z > 0.0 ? 4.0 : 5.0; }
    const float CELL_PX = 48.0;
    vec2 g = q / (CELL_PX * uStarPixel);
    vec2 id = floor(g) + face * 17.0;
    vec2 fr = fract(g);
    if (hash12(id + 7.7) < 0.94) return vec3(0.0);
    vec2 s = vec2(hash12(id), hash12(id + 41.0));
    float b = hash12(id + 13.1);
    float rad = 0.7 + 1.5 * b * b * b; // px
    float d = length((fr - (0.1 + 0.8 * s)) * CELL_PX);
    float i = (1.0 - smoothstep(rad * 0.5, rad + 0.7, d)) * (0.35 + 0.65 * b);
    return vec3(0.85, 0.9, 1.0) * i;
  }
`;
