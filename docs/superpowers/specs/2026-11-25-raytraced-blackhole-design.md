# Ray-traced black hole: design

## Intent
The user wants the hero black hole to have the same level of detail as the reference screenshot, or more, and to animate. The reference breakdown is `2026-11-25-blackhole-reference-dissection.md` (read it first), and the image will be at `docs/reference/blackhole-reference.png`. The user chose **approach B: real ray-traced light bending with volumetric gas**, over a generated texture (A) or a hybrid (C).

## Goals
- Match the breakdown §1–§8 at 1280×800 and 1920×1080. Compare side by side with the reference. The look follows the reference palette (pale pink-white, desaturated, cool), not orange "Gargantua".
- Lensing is physically motivated:
  - The shadow, the photon ring and the far disk arching over the hole come from bent rays, not drawn shapes.
  - Doppler beaming makes the approaching side brighter.
  - The gas is volumetric, with sharp filaments and dark gaps.
- Animated on capable GPUs: Keplerian gas flow, evolving filaments, a shimmering ring, rider dots, tumbling shards, animated grain.
- Every visitor sees full quality, at least as a still frame. Motion is what needs the GPU.

## Non-goals
- Physical accuracy beyond what reads right: no Kerr spin, no redshift-accurate spectra.
- New UI or content changes.
- Changes to the interactive stars, the routing or the panels.

## Anti-goals
- Copying the reference site's name, logo, nav or copy.
- A page that janks: scrolling and panels must stay responsive.
- Breaking the existing contracts: `SceneHandle`, `window.__scene`, the tiers, the e2e suite and the panels for tier none.

## Approaches
| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Generated high-res gas texture, cheap animation | Fast and sharp, but the gas only shears and rotates | Not chosen |
| **B** | **Full-screen ray-marched shader: bent rays + volumetric disk** | Most realistic, with gas that changes shape; heavy, so it needs dynamic resolution and still-frame fallbacks | **Chosen by the user** |
| C | A plus B's effects on strong GPUs | Best result, most work | Possible later upgrade |

## Design

### Renderer (my call)
- One full-screen quad with a fragment shader (three.js `ShaderMaterial`) renders into a render target at a **render scale** (a fraction of the canvas resolution). It is upsampled to the canvas and composited with bloom and a final post pass.
- **Ray integration:** Schwarzschild-like photon paths with the standard bending approximation `a = -1.5·h²·p/|p|⁵` (`h = |p×v|`), stepped with Verlet and adaptive step size (small near the hole, large far away).
  - The ray stops when captured (r < r_s), when it escapes (r > R_max), or after the step budget runs out.
  - Captured rays give the shadow. The photon ring and the lensed far-side arch emerge from the integration.
- **Placement:** an off-centre projection (principal point shift) puts the hole at (0.74, 0.37) on landscape screens, with a horizon radius of about 0.12 of the viewport width. Portrait screens get a centred, smaller hole in the upper area, as before.
- **Camera inclination:** about 78° from face-on, matching the strong foreshortening. The near disk edge slants down to the right by about 6–8°.

### Volumetric disk (my call)
- **Volume:** r from about 3 r_s to about 18 r_s. The height scale grows with r, with extra puff on the far side so the plumes show.
- **Filaments:** density is anisotropic 3D noise in (r, φ − ω(r)·t, y), with frequency stretched along φ so strands follow the orbits. A ridged/threshold remap gives **sharp strands with dark gaps**. ω ∝ r^−1.5, so inner gas shears ahead.
- **Emission:** temperature falls with r, so the inner gas is pink-white and the outer gas blue-grey. The far-side dust gets an amber tint (breakdown §4). Doppler beaming g^3 makes the lower-left bright. The colour grade maps to the reference palette.
- **Marching:** front-to-back absorption and emission along the bent ray, with an early exit at opacity ≥ 0.98.

### Stylised layers from the reference (drawn in the shader where possible, so they lens correctly)
- **Horizon grid:** a 3D sphere wireframe (about 10 meridians × 8 parallels, pole tilted about 20°) drawn on captured rays, using the ray's entry direction. It has a dark maroon radial fill (breakdown §2).
- **Orbit lines:** 12 thin rings in the disk plane, drawn where a ray crosses y = 0 at those radii, so the far halves lens over the top. Some are dashed, and some carry moving "rider" dots.
- **Shards:** a few dozen triangle sprites, drawn in raster on top, slowly tumbling. This reuses the star layer's pattern but is a separate object.
- **Background:** procedural stars from a direction hash, lensed through the ray. The nebula stays in CSS behind a transparent clear. The existing interactive star layer stays drawn on top.
- **Post pass:** selective bloom (the ring and inner disk; the shadow stays dark), fine horizontal scanlines (2–3 px period, low contrast, mostly visible on bright areas), animated film grain, vignette.

### Tiers and performance (my call)
| Tier | Behaviour |
|---|---|
| high | Animated. Dynamic render scale starts at 0.75; the probe steps it down to 0.6, 0.5 and then 0.4 while fps < 30. Only below 30 fps at 0.4 does it downgrade to low. |
| low | **One full-quality still frame**, rendered once at scale 1.0. No continuous ray marching. The interactive stars and shards still animate in raster. |
| still | Same still frame; no motion at all. |
| none | CSS fallback plus a **pre-rendered image of our own render** (`src/assets/blackhole-still.webp`, made with our renderer and committed), so even no-WebGL visitors see the real look. |

- **Step budgets:** about 200 geodesic steps on high and 300 for the one-off still frame. Disk marching uses up to 64 samples on high and 128 on the still frame.
- **Re-render triggers on low and still:** resize and the end of a transition.

### Transitions (keep the contracts)
- **Dive (`#portfolio`):** the camera flies into the hole for real in the ray-traced scene, ending black. On low and still tiers it is a crossfade to black over the still frame, with no per-frame ray marching.
- **Warp (`#services`, `#clients`):** the existing streak layer over the ray-traced frame. The ray-traced layer fades out with `diskFade`.
- `window.__scene` frame, state and progress semantics are unchanged, so the e2e suite stays valid.

### Files (my call)
- `src/scene/raymarch/geodesic.glsl.ts`: ray integration and capture.
- `src/scene/raymarch/disk.glsl.ts`: density, emission, colour.
- `src/scene/raymarch/overlays.glsl.ts`: grid, orbit lines, riders, procedural stars.
- `src/scene/raymarch/post.ts`: bloom, scanlines, grain.
- `src/scene/raymarch/index.ts`: assembles the shader and owns the render target and the scale logic.
- **Mirrors in plain TS for unit tests:** pure maths such as geodesic stepping, filament remap, placement and the scale ladder.
- **Replaced:** `src/scene/disk.ts` and `horizon.ts`. **Kept:** `blackhole.ts` orchestration, `stars.ts`, `transitions.ts` (warp streaks), the dive camera values and the probe.

## Decisions from the builder check (my calls)
1. **The still frame never freezes the page.**
   - On low and still it renders **progressively in horizontal bands**, at most about 8 ms of GPU work per animation frame, into a persistent target that is shown as it fills.
   - Phones (low tier) use scale 0.75 at DPR 1.
   - When the renderer is software (SwiftShader/llvmpipe) and `?tier=` is not forced, show the prebaked `blackhole-still.webp` instead of ray tracing.
   - `__scene.frame` keeps counting raster frames, and a new `__scene.traced` counts finished ray-traced frames. That gives the e2e "exactly one" check: `traced === 1` on low and still.
2. **Dive on low and still** is a crossfade to black over the still frame. There is no camera motion and no extra ray tracing.
3. **TIER_CONFIG.** `particles` stays as the interactive-star count, and `__scene.particles` keeps its meaning (the star layer toggle), so the existing e2e tests stand unchanged.
   - Replace `spin`, `lensing` and `bloom` with `animated`, `startScale`, `geodesicSteps` and `diskSamples`.
   - `maxDpr` stays.
   - Update tier.ts, its tests and constraints.md together.
4. **Placement during the dive.** The principal-point shift eases to the centre as the dive progresses, so the camera flies into a centred hole. The warp keeps the shift.
5. **Fallback image.** There is one wide webp of our render, shown with `background-size: cover`.
   - Landscape uses `background-position: 74% 37%`.
   - Under 768px wide or in portrait, a media query sets `background-position: 70% 30%`, so the hole stays in view.
   - Generate it from our renderer with headless Chromium at 2400×1350.

## What's left to the builder
- Exact constants, noise functions and colour-grade curves, tuned by side-by-side screenshots with the reference. The task is not done until a side-by-side shows the filament, ring and grid detail at reference level.
- The selective bloom technique.
- Whether `blackhole.ts` needs splitting.

## Dependencies
- The user saves the reference image to `docs/reference/blackhole-reference.png`. Builders can't see chat images.

## Verification
- **Unit:** the pure maths mirrors (geodesic step capture and escape, filament remap range, scale ladder, placement).
- **E2E:** the existing 14 tests stay green. Add:
  - one test that low and still render exactly one ray-traced frame (counter on `__scene`)
  - one test that high keeps rendering
- **Visual:** side-by-side screenshots against the reference at 1280×800 and 1920×1080, plus a 390×844 portrait.
- **Performance:** report fps and the chosen render scale on SwiftShader and on the local Intel integrated GPU, and the still-frame render time on low.
