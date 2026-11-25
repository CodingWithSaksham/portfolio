import * as THREE from "three";
import { planeVert, SMOKE_GLSL, smokeDefines } from "./disk";

// Units: horizon radius = 1 (see disk.ts).
const RING_OUT = 1.33;
const REACH = 1.95; // nothing (ring glow, arch) is visible beyond this radius

// Camera-facing photon ring (the lensed image of the disk) with a soft outer glow and,
// over the top, the lensed far side of the disk as a smoky arch. It sits in the group's
// XY plane; the camera never rotates, so it always faces it.
const ringFrag = /* glsl */ `
  uniform float uTime;
  uniform float uSpin;
  uniform float uFade;
  varying vec2 vP;
  ${SMOKE_GLSL}
  void main() {
    float r = length(vP);
    // Inside the horizon (drawn black underneath) and past the glow, every term below is 0.
    if (r < 0.98 || r > ${REACH.toFixed(2)}) discard;
    vec2 dir = vP / r;
    float th = atan(vP.y, vP.x);
    float lit = 0.5 + 0.5 * dot(dir, vec2(-0.7071, -0.7071)); // 1 at lower-left

    float body = smoothstep(0.985, 1.025, r) * (1.0 - smoothstep(${(RING_OUT - 0.09).toFixed(2)}, ${RING_OUT.toFixed(2)}, r));
    float bodyA = 0.0;
    if (body > 0.0) {
      float fine = fbm(vec3(cos(th) * 5.0, sin(th) * 5.0, r * 70.0));
      float streak = 0.86 + 0.08 * sin(r * 240.0) + 0.16 * (fine - 0.5);
      bodyA = body * (0.82 + 0.12 * lit) * streak;
    }
    vec3 bodyCol = mix(vec3(0.5, 0.52, 0.56), vec3(0.68, 0.52, 0.56), lit * lit);

    float glow = smoothstep(1.0, ${RING_OUT.toFixed(2)}, r) * exp(-max(r - ${RING_OUT.toFixed(2)}, 0.0) * 9.0) * 0.12;
    float up = smoothstep(-0.3, 0.6, dir.y + 0.3 * dir.x); // the arch leans to the upper right
    // Reaches further out on the right, where the reference arch sweeps off toward the corner.
    float outer = 1.62 + 0.3 * smoothstep(0.0, 1.0, dir.x);
    float arch = up * smoothstep(1.2, 1.36, r) * (1.0 - smoothstep(outer - 0.35, outer, r));
    if (arch > 0.0) arch *= (0.3 + 0.7 * smoothstep(0.3, 0.7, flowSmoke(r * 1.15, th, uTime * uSpin, 0.0))) * 0.8; // smoke only where the arch shows
    vec3 under = mix(vec3(0.62, 0.64, 0.68), vec3(0.34, 0.4, 0.46), smoothstep(1.35, 1.8, r)) * arch + vec3(0.45, 0.44, 0.48) * glow;
    float underA = clamp(arch + glow, 0.0, 1.0);

    float a = (bodyA + (1.0 - bodyA) * underA) * uFade;
    vec3 col = (bodyCol * bodyA + (1.0 - bodyA) * under) * uFade;
    gl_FragColor = vec4(col, a);
  }
`;

export function makeHorizon(spin: number) {
  const group = new THREE.Group();

  // Black disc at z=0 that writes depth: the far half of the disk and the back of the grid sphere hide behind it.
  const black = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true }));
  black.renderOrder = -1;

  const src = new THREE.SphereGeometry(0.99, 12, 8);
  const wire = new THREE.LineSegments(
    new THREE.WireframeGeometry(src),
    new THREE.LineBasicMaterial({ color: 0x7a86a4, transparent: true, opacity: 0.08, depthWrite: false }),
  );
  src.dispose();
  wire.rotation.set(0.35, 0.4, -0.25);

  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(REACH * 2, REACH * 2),
    new THREE.ShaderMaterial({
      vertexShader: planeVert,
      fragmentShader: ringFrag,
      defines: smokeDefines(spin),
      uniforms: {
        uTime: { value: 0 },
        uSpin: { value: spin },
        uFade: { value: 1 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    }),
  );
  ring.renderOrder = 2;
  group.add(black, wire, ring);

  return {
    group,
    update(time: number, fade: number) {
      black.material.opacity = fade;
      wire.material.opacity = 0.08 * fade;
      ring.material.uniforms.uTime!.value = time;
      ring.material.uniforms.uFade!.value = fade;
    },
  };
}
