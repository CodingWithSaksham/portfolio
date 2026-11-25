import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

const BLOOM = 0.2;

/** Post chain over the main scene. Plain bloom for now (R3 adds scanlines, grain and vignette). */
export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, dpr: number) {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(dpr);
  // Only the near-white ring and inner disk pass the threshold, so the shadow stays dark.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM, 0, 0.85);
  // Mute the widest blur mips: their haze would turn the black horizon grey.
  bloom.compositeMaterial.uniforms.bloomFactors!.value = [1.0, 0.8, 0.45, 0.12, 0.0];
  const output = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(output);
  return {
    setSize: (w: number, h: number) => composer.setSize(w, h),
    /** `boost` scales the bloom (the dive ramps it up). */
    render(boost: number) {
      bloom.strength = BLOOM * boost;
      composer.render();
    },
    dispose() {
      bloom.dispose();
      output.dispose();
      composer.dispose();
    },
  };
}
