import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GRAIN_AMP, grainFrame, postPixelRatio, SCAN_AMP, SCAN_PERIOD } from "./overlay-math";

const BLOOM = 0.12;
const VIGNETTE = 0.38;

/** Final grade, run at canvas size: ring brushing, scanlines, grain, vignette. Mirrors overlay-math.ts (the GLSL hash differs from the TS one). */
const gradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uCss: { value: new THREE.Vector2(1, 1) }, // viewport in CSS px
    uDpr: { value: 1 },
    uHole: { value: new THREE.Vector3(0, 0, 1) }, // shadow centre (x, y from the top) and radius, CSS px
    uRing: { value: 1 }, // strength of the brushed ring streaks
    uGrain: { value: 0 }, // grain frame; constant when static
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCss;
    uniform float uDpr, uRing, uGrain;
    uniform vec3 uHole;
    varying vec2 vUv;

    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float ringStreak(float r) {
      float i = floor(r), u = smoothstep(0.0, 1.0, r - i);
      return mix(hash(vec2(i, 1.7)), hash(vec2(i + 1.0, 1.7)), u);
    }

    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 css = gl_FragCoord.xy / uDpr;
      float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));

      // brushed concentric streaks on the bright gas around the hole
      float rr = length(vec2(css.x, uCss.y - css.y) - uHole.xy);
      float band = smoothstep(0.9 * uHole.z, 1.1 * uHole.z, rr) * (1.0 - smoothstep(1.3 * uHole.z, 1.6 * uHole.z, rr));
      float brush = (ringStreak(rr * 0.6) - 0.5) * (0.7 + 0.6 * ringStreak(rr * 0.11 + 9.0));
      float ringLit = band * uRing * smoothstep(0.3, 0.75, lum);
      c.rgb *= 1.0 + 0.07 * brush * ringLit;
      // the ring is brightest and pinkest on its lower-left (#e9dfe2 in the reference), dimmer and greyer on its top-right
      vec2 dv = (vec2(css.x, uCss.y - css.y) - uHole.xy) / max(rr, 1.0);
      c.rgb *= 1.0 + ringLit * dot(dv, vec2(-0.7071, 0.7071)) * vec3(0.07, 0.02, 0.045);

      // scanlines on the bright areas only
      float wave = 0.5 + 0.5 * cos(6.2831853 * css.y / ${SCAN_PERIOD.toFixed(1)});
      c.rgb *= 1.0 - ${SCAN_AMP.toFixed(3)} * smoothstep(0.25, 0.85, lum) * (1.0 - wave);

      // vignette and grain are coverage (premultiplied, over black / white specks), so they also reach the transparent backdrop
      vec2 q = (vUv - 0.5) * vec2(uCss.x / uCss.y, 1.0);
      float vg = ${VIGNETTE.toFixed(2)} * smoothstep(0.45, 1.15, length(q));
      c.rgb *= 1.0 - vg;
      c.a += vg * (1.0 - c.a);
      float gr = hash(floor(css) + uGrain * vec2(17.0, 31.0)) - 0.5;
      float gk = abs(gr) * ${GRAIN_AMP.toFixed(3)} * (0.5 + 0.5 * smoothstep(0.0, 0.25, lum)) * (1.0 - c.a);
      c.rgb += max(sign(gr), 0.0) * gk;
      c.a += gk;
      gl_FragColor = c;
    }
  `,
};

/**
 * Post chain over the main scene: selective bloom (only the near-white ring and inner disk pass the threshold), then the grade.
 * The scene, bloom and output run at `postPixelRatio(dpr)` (CSS pixels), so a HiDPI iGPU doesn't pay for 4K; the grade pass draws to the canvas.
 */
export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, dpr: number) {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(postPixelRatio(dpr));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM, 0, 0.85);
  // Mute the widest blur mips: their haze would turn the black horizon grey.
  bloom.compositeMaterial.uniforms.bloomFactors!.value = [1.0, 0.8, 0.45, 0.12, 0.0];
  const output = new OutputPass();
  const grade = new ShaderPass(gradeShader);
  grade.uniforms.uDpr!.value = dpr;
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(output);
  composer.addPass(grade);
  return {
    setSize(w: number, h: number) {
      composer.setSize(w, h);
      grade.uniforms.uCss!.value.set(w, h);
    },
    /** Shadow centre and radius in CSS pixels (y from the top): where the ring streaks centre. */
    setHole(x: number, y: number, r: number) {
      grade.uniforms.uHole!.value.set(x, y, r);
    },
    /**
     * `boost` scales the bloom (the dive ramps it up). `fx.animated` animates the grain (otherwise it is one frozen pattern, so a
     * still frame never changes); `fx.ring` (0..1) is the brushed-streak strength.
     */
    render(boost: number, fx: { time: number; animated: boolean; ring: number }) {
      bloom.strength = BLOOM * boost;
      grade.uniforms.uRing!.value = fx.ring;
      grade.uniforms.uGrain!.value = grainFrame(fx.time, fx.animated);
      composer.render();
    },
    dispose() {
      bloom.dispose();
      output.dispose();
      grade.dispose();
      composer.dispose();
    },
  };
}
