/**
 * Stylised layers drawn inside the ray march so they lens. PLACEHOLDERS: R3 replaces the bodies.
 * Uniforms available: uCamPos, uPixel (radians per traced pixel), uTime. Helpers: hash12. Constants: B_CRIT.
 * - overlayDiskCrossing(p, t): where a ray crosses y = 0 at p; premultiplied rgba, composited in depth order with the gas.
 * - overlayGrid(rayPos, rayDir, captured): rayPos/rayDir are the camera ray (straight, before bending); composited over the shadow fill.
 * - starsBackground(dir): sky radiance along the escaped (bent) direction; transparent elsewhere so the CSS nebula shows.
 */
export const OVERLAYS_GLSL = /* glsl */ `
  const float ORBIT_R0 = 2.8;
  const float ORBIT_STEP = 1.11; // radius ratio between neighbouring orbit lines

  vec4 overlayDiskCrossing(vec3 p, float t) {
    float r = length(p.xz);
    float k = clamp(floor(log(r / ORBIT_R0) / log(ORBIT_STEP) + 0.5), 0.0, 11.0);
    float d = abs(r - ORBIT_R0 * pow(ORBIT_STEP, k));
    float w = max(0.01, uPixel * distance(uCamPos, p));
    float a = 0.05 * (1.0 - smoothstep(0.5 * w, 1.5 * w, d));
    return vec4(vec3(a), a);
  }

  vec4 overlayGrid(vec3 rayPos, vec3 rayDir, bool captured) {
    if (!captured) return vec4(0.0);
    float R = B_CRIT * 0.98;
    float b = dot(rayPos, rayDir);
    float disc = b * b - dot(rayPos, rayPos) + R * R;
    if (disc <= 0.0) return vec4(0.0);
    vec3 hit = rayPos + rayDir * (-b - sqrt(disc));
    vec3 n = hit / R;
    float c = cos(0.35), s = sin(0.35); // pole tilted ~20 deg toward the viewer
    n = vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z);
    float lat = asin(clamp(n.y, -1.0, 1.0));
    float lon = atan(n.z, n.x);
    float px = uPixel * distance(uCamPos, hit) / R; // one pixel in radians on the sphere
    float dLat = abs(fract(lat * 8.0 / 3.14159265 + 0.5) - 0.5) * 3.14159265 / 8.0;
    float dLon = abs(fract(lon * 10.0 / 6.2831853 + 0.5) - 0.5) * 6.2831853 / 10.0 * cos(lat);
    float line = 1.0 - smoothstep(0.5 * px, 1.5 * px, min(dLat, dLon));
    float a = 0.12 * line;
    return vec4(vec3(0.34, 0.3, 0.48) * a, a);
  }

  vec3 starsBackground(vec3 dir) {
    const float CELL = 0.012; // radians
    vec2 uv = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0))) / CELL;
    vec2 id = floor(uv);
    float h = hash12(id);
    if (h < 0.9) return vec3(0.0);
    vec2 centre = id + 0.2 + 0.6 * vec2(hash12(id + 17.0), hash12(id + 41.0));
    float dPx = length(uv - centre) * CELL / uPixel;
    float lum = (h - 0.9) * 10.0;
    return vec3(0.85, 0.89, 1.0) * lum * lum * exp(-dPx * dPx * 1.5);
  }
`;
