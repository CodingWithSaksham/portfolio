import * as THREE from "three";
import { DISK_GLSL } from "./disk.glsl";
import { GEODESIC_GLSL } from "./geodesic.glsl";
import { OVERLAYS_GLSL } from "./overlays.glsl";
import { B_CRIT, gasFrame, nextBandRows, paceBaseline } from "./math";

export interface RaymarchOpts {
  steps: number;
  samples: number;
  /** Software renderer on the animated tier (forced only): compile without the gas noise, riders and dust (GAS_LITE). Still frames keep the full shader. */
  gasLite?: boolean;
}

/** Camera for the traced view: position, basis (right, up, forward) and the off-centre projection from math.ts. */
export interface TraceView {
  pos: THREE.Vector3;
  basis: THREE.Matrix3;
  shiftX: number;
  shiftY: number;
  tanX: number;
  tanY: number;
}

const clipVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const traceFrag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCamPos;
  uniform mat3 uCamBasis;
  uniform vec4 uProj; // shift.xy, tan.xy
  uniform float uPixel;
  uniform float uStarPixel;
  varying vec2 vUv;

  const float B_CRIT = ${B_CRIT.toFixed(5)}; // shadow radius (critical impact parameter)
  const float KAPPA = 2.2; // gas absorption per unit density and length

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  ${DISK_GLSL}
  ${OVERLAYS_GLSL}
  ${GEODESIC_GLSL}

  void main() {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 rd = normalize(uCamBasis * vec3((ndc - uProj.xy) * uProj.zw, 1.0));
    vec4 c = march(uCamPos, rd, uTime, hash12(gl_FragCoord.xy));
    c.rgb = 1.0 - exp(-c.rgb); // soft tone curve: keeps the ring and inner disk near white without clipping
    gl_FragColor = c;
  }
`;

const showFrag = /* glsl */ `
  uniform sampler2D tMap;
  uniform float uFade;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(tMap, vUv) * uFade;
  }
`;

/**
 * Ray-traced black hole layer. Traces into its own render target at `scale` of the viewport in CSS pixels (not device pixels);
 * `display` is a full-screen quad (premultiplied) that shows the target in the main scene.
 */
export function createRaymarch(renderer: THREE.WebGLRenderer, opts: RaymarchOpts) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const uniforms = {
    uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uCamBasis: { value: new THREE.Matrix3() },
    uProj: { value: new THREE.Vector4() },
    uPixel: { value: 0.001 },
    uStarPixel: { value: 0.001 }, // uPixel of the home view: the dive widens the view, but the star grid must not reshuffle
    // R2 gas hook: the disk's strata frame (disk.glsl.ts), set once from the home camera by setGasCamera.
    uGasCam: { value: new THREE.Vector3(0, 0, 40) },
    uGasUp: { value: new THREE.Vector3(0, 1, 0) },
    uGasFwd: { value: new THREE.Vector3(0, 0, -1) },
  };
  const quad = new THREE.PlaneGeometry(2, 2);
  const traceMat = new THREE.ShaderMaterial({
    vertexShader: clipVert,
    fragmentShader: traceFrag,
    uniforms,
    defines: { STEPS: opts.steps, SAMPLES: opts.samples, ...(opts.gasLite ? { GAS_LITE: 1 } : {}) },
    depthTest: false,
    depthWrite: false,
  });
  const traceMesh = new THREE.Mesh(quad, traceMat);
  traceMesh.frustumCulled = false;
  const traceCam = new THREE.OrthographicCamera();

  const showMat = new THREE.ShaderMaterial({
    vertexShader: clipVert,
    fragmentShader: showFrag,
    uniforms: { tMap: { value: target.texture }, uFade: { value: 1 } },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const display = new THREE.Mesh(quad, showMat);
  display.frustumCulled = false;
  display.renderOrder = 5; // over the interactive stars, so the shadow and gas hide the ones behind the hole

  let cssW = 1;
  let cssH = 1;
  let scale = 1;
  let homeTan = 1; // tanX of the home (undived) view
  let row = 0; // progressive cursor, rows done from the top
  let bandRows = 16;
  let minDelta = Infinity; // pacing baseline: the display's frame interval
  let warming = false;
  let ready = false;

  function resizeTarget() {
    const w = Math.max(1, Math.round(cssW * scale));
    const h = Math.max(1, Math.round(cssH * scale));
    uniforms.uStarPixel.value = (2 * homeTan) / w;
    if (w === target.width && h === target.height) return;
    target.setSize(w, h);
    row = 0;
  }

  function draw() {
    const prev = renderer.autoClear;
    renderer.autoClear = false; // the quad covers every pixel; a clear would also wipe finished bands
    renderer.setRenderTarget(target);
    renderer.render(traceMesh, traceCam);
    renderer.setRenderTarget(null);
    renderer.autoClear = prev;
  }

  return {
    display,
    /**
     * Compile the trace shader, off the main thread where the browser can (KHR_parallel_shader_compile), so the first
     * trace doesn't freeze the page. Nothing traces until this resolves; a caller that never traces never pays for it.
     */
    warm() {
      if (warming) return;
      warming = true;
      renderer.setRenderTarget(target); // so the program matches the render-target variant draw() uses
      renderer
        .compileAsync(traceMesh, traceCam)
        .catch(() => {}) // a failed compile surfaces at draw time, as before
        .finally(() => (ready = true));
      renderer.setRenderTarget(null);
    },
    /** Forget the pacing baseline: the render loop restarted (hidden tab, another display). */
    resetPacing() {
      minDelta = Infinity;
    },
    /**
     * Viewport size in CSS pixels: the traced resolution is this times the scale, independent of device pixel ratio. A real change restarts a still frame.
     * `homeTanX`: the home view's tanX at this aspect; it fixes the star grid's pixel size.
     */
    setSize(w: number, h: number, homeTanX: number) {
      cssW = w;
      cssH = h;
      homeTan = homeTanX;
      resizeTarget();
    },
    setScale(s: number) {
      scale = s;
      resizeTarget();
    },
    setView(v: TraceView, time: number) {
      uniforms.uTime.value = time;
      uniforms.uCamPos.value.copy(v.pos);
      uniforms.uCamBasis.value.copy(v.basis);
      uniforms.uProj.value.set(v.shiftX, v.shiftY, v.tanX, v.tanY);
      uniforms.uPixel.value = (2 * v.tanX) / target.width;
    },
    /** R2 gas hook: the home camera position; the disk's thin strata are laid out in its screen height. */
    setGasCamera(pos: THREE.Vector3) {
      const g = gasFrame([pos.x, pos.y, pos.z]);
      uniforms.uGasCam.value.fromArray(g.cam);
      uniforms.uGasUp.value.fromArray(g.up);
      uniforms.uGasFwd.value.fromArray(g.fwd);
    },
    setFade(f: number) {
      showMat.uniforms.uFade!.value = f;
      display.visible = f > 0.001;
    },
    /** Trace the whole frame (animated tier). Returns false while the shader is still compiling. */
    renderFull() {
      if (!ready) return false;
      target.scissorTest = false;
      draw();
      return true;
    },
    /**
     * Trace the next horizontal band of a still frame, sized from `lastFrameMs` (the rAF delta) to stay within
     * about one frame's spare time. Returns true when this call finished the frame.
     */
    renderBand(lastFrameMs: number) {
      const H = target.height;
      if (!ready || row >= H) return false;
      // The first delta after (re)starting the loop can be a partial interval; no display refreshes faster than 4 ms.
      minDelta = paceBaseline(minDelta, lastFrameMs);
      if (lastFrameMs >= 4) bandRows = nextBandRows(bandRows, lastFrameMs, minDelta, Math.ceil(H / 8));
      const rows = Math.min(bandRows, H - row);
      target.scissor.set(0, H - row - rows, target.width, rows);
      target.scissorTest = true;
      draw();
      row += rows;
      return row >= H;
    },
    get pending() {
      return row < target.height;
    },
    dispose() {
      target.dispose();
      quad.dispose();
      traceMat.dispose();
      showMat.dispose();
    },
  };
}
