/**
 * Accretion disk gas, in the y = 0 plane (units r_s = 1). PLACEHOLDER: a smooth thin emissive disk; R2 replaces the bodies.
 * Contract used by geodesic.glsl.ts: DISK_RIN, DISK_ROUT, diskHalfHeight(r) (the slab the marcher samples inside),
 * diskDensity(p, t) and diskEmission(p, rayDir, density, t) (linear radiance per unit length, already scaled by density).
 * Colours are linear (the output pass converts to sRGB).
 */
export const DISK_GLSL = /* glsl */ `
  const float DISK_RIN = 1.8; // inside the ISCO, so the lensed images reach the shadow edge as in the reference
  const float DISK_ROUT = 9.0;

  float diskScaleHeight(float r) {
    return 0.04 + 0.06 * r; // puffs up outward
  }

  float diskHalfHeight(float r) {
    return 3.0 * diskScaleHeight(r);
  }

  float diskDensity(vec3 p, float t) {
    float r = length(p.xz);
    float edge = smoothstep(DISK_RIN, DISK_RIN + 0.2, r) * (1.0 - smoothstep(DISK_ROUT * 0.6, DISK_ROUT, r));
    float hIn = 0.04 + 0.03 * r; // thin dense inner annulus: crisp ring images
    float hOut = diskScaleHeight(r); // puffy faint outer gas
    float yi = p.y / hIn, yo = p.y / hOut;
    float inner = 4.0 * (1.0 - smoothstep(2.6, 3.4, r)) * exp(-yi * yi * yi * yi); // flat-topped profiles: crisp edges
    float outer = (0.03 + 0.25 * (1.0 - smoothstep(3.5, 7.0, r))) * exp(-yo * yo * yo * yo);
    return edge * (inner + outer);
  }

  vec3 diskEmission(vec3 p, vec3 rayDir, float density, float t) {
    float r = length(p.xz);
    vec3 hot = vec3(0.79, 0.62, 0.68);  // #e6c9d3
    vec3 cool = vec3(0.35, 0.43, 0.54); // #9fb0c2
    vec3 c = mix(hot, cool, smoothstep(2.8, 6.0, r));
    // Doppler beaming g^3: the gas orbits clockwise seen from +y, so the screen-left side approaches the camera.
    float beta = sqrt(0.5 / r);
    vec3 vel = normalize(vec3(p.z, 0.0, -p.x));
    float g = sqrt(1.0 - beta * beta) / (1.0 - beta * dot(vel, -rayDir));
    // Source function times opacity: thick gas converges to the colour c (times beaming).
    return c * 2.0 * KAPPA * density * mix(1.0, g * g * g, 0.3); // softened: the reference ring is nearly even
  }
`;
