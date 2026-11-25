# Reference black hole: breakdown

Source: the user's reference screenshot (1236×892), at `docs/reference/blackhole-reference.png` once saved. Only the black hole visual is recreated: never the site's name, logo, nav or copy. Coordinates are fractions of the viewport, as (x, y).

## 0. Notes from the 1885×1398 capture (these take precedence over the rest)
- **Shadow centre** is at about (0.74, 0.31) at this aspect (1.35), with radius about 0.12 of the width. The **ring is not concentric with the shadow**: its centre sits lower, at about (0.74, 0.37). The ring is thinnest at the top (about 0.2 R) and thickest at the bottom (about 0.45 R), so the shadow sits in the upper part of the ring. This is the lensed underside of the disk, and it comes out of the light bending.
- **The grid continues outside the shadow.** Faint sphere-grid lines and orbit lines show through the semi-transparent disk and the lower ring (lower-right). Draw the grid on a sphere of about 1.1–1.3 R in front of the gas with low opacity, not only inside the shadow.
- **Near disk band:** its top edge runs from about (0.63, 0.37) to (0.85, 0.41), crossing the lower shadow. The band is bright and nearly opaque.
- **Bright inner knot:** a warm white-peach knot on the left disk at about (0.42, 0.35), the brightest gas (Doppler-approaching side).
- **Upper-right plumes** rise to about y = 0.07 above the hole: a large arching cloud with filament streaks, partly lensed.
- **Orbit lines:** the outermost passes x ≈ 0.25 on the left and exits the right edge at y ≈ 0.65. Riders and dots sit on them.
- **Scanlines and interlacing** are clearly visible on the ring and on the right disk: a horizontal 2–3px period.

## 1. Composition
- **Hole centre** is at about (0.74, 0.37). The horizon radius is about 0.12 of the viewport width.
- **The system is asymmetric.** The whole system spans from about x = 0.25 off to the right edge. Most of the gas trails to the LEFT of the hole, like a comet tail, and very little is drawn on the right.
- **The bottom-left 40% of the screen is empty** and holds the headline.

## 2. The shadow (event horizon)
- **Fill:** not flat black. It is a very dark maroon to black radial gradient, about `#1a0e13` at the edge and `#0b0709` at the centre.
- **Wireframe sphere** inside the shadow:
  - About 10 meridians and 8 parallels of a sphere, drawn as thin (1px) grey-violet lines at about 25–35% opacity.
  - The lines are slightly brighter near the lower rim.
  - The grid reads as a 3D sphere, with its pole tilted toward the viewer at about 20°. It is not a flat circle.
- **Near-side crossing:** the near side of the disk cuts across the lower third of the shadow. The disk's top edge is crisp and slants DOWN to the right (about 6–8°).

## 3. The photon ring
- **Shape:** a nearly perfect circle round the shadow.
- **Thickness:** very thick, about 35–40% of the horizon radius.
- **Edges:** the inner edge is crisp and the outer edge is soft, with a wide faint halo of about 0.5 horizon radii.
- **Colour:** pale white with a pink-peach tint, about `#e9dfe2` at its brightest, which is on the lower-left. The top-right is slightly dimmer and greyer.
- **Texture:**
  - Many very fine concentric streaks: sub-pixel arcs, like brushed metal.
  - A fine horizontal scanline pattern (see §8).
  - It is not smooth airbrush.
- **What it is physically:** the lensed image of the disk's back and underside. Its brightness varies slightly with angle (Doppler beaming: the side moving toward the viewer is brighter).

## 4. Accretion disk (the gas)
- **Tilt:** about 75–80° from face-on, so it is strongly foreshortened. The near side passes in front of the lower shadow. The far side arcs ABOVE the ring at the top-right as wispy plumes (the lensed back of the disk).
- **Inner region**, from the ring out to about 2× the horizon radius:
  - A dense, bright band in pink-white, about `#e6c9d3`.
  - Almost opaque in front of the shadow.
  - Sharp-edged along its top.
- **Outer region (the key detail):**
  - Long, thin, sharp **filaments and strands** that follow the orbits, with **dark gaps** between them. It looks like stretched smoke or combed hair, not soft fog.
  - The strands are sheared: inner strands are dragged further round than outer ones (Keplerian), so they spiral slightly.
  - Colour shifts from white-blue-grey (about `#9fb0c2`) to transparent outward.
  - In the upper-left, behind the hole, the dust is warmer **brown/amber**, about `#8a6a4a` at 40% opacity, mixed into the filaments.
  - There is motion-blur smearing along the orbit direction on the left tail.
- **Thickness:** there is visible vertical puffiness (the disk has height), most of it above the plane at the top-right (the plumes).

## 5. Orbit lines
- **Count and placement:** about 10–14 concentric thin ellipses in the disk plane, centred on the hole, all with the disk's tilt. The outermost reaches x ≈ 0.25 on the left and runs off the right edge below the hole (y ≈ 0.62–0.68).
- **Style:**
  - 1px lines, white at about 12–25% opacity.
  - Some are solid. Some are made of dots or dashes, with small bright points riding on them.
  - Spacing grows outward.
- **Layering:** they pass behind the hole on the far side and in front of it on the near side, so they are depth-correct.

## 6. Particles and dust
- **In the disk:** hundreds of tiny bright points (1–3px, white), denser near the ring and on the left tail. Some sit on the orbit lines.
- **Shards:** scattered across the whole screen are small **triangular or shard-shaped** white particles (3–6px), at random rotations, a few dozen of them. Examples sit near the left edge and lower-middle. This is a signature detail.
- **Background stars:** sparse pinpoints with a few brighter ones, and no visible twinkle in a still image.

## 7. Background
- **Base:** deep blue-charcoal, about `#14171e`, with a vignette.
- **Nebula blobs:** soft out-of-focus blobs, all very low saturation and heavily blurred:
  - amber/orange, upper-centre, around (0.40, 0.12)
  - maroon/red, left, around (0.10, 0.45) and (0.25, 0.55)
  - teal/dark-cyan haze, right and lower-left

## 8. Global post-processing (gives the "rendered" feel)
- **Fine horizontal scanlines** across the bright areas: a 2–3px period at very low contrast. They are most visible on the ring and on the right side of the disk.
- **Film grain/noise** over everything.
- **Soft bloom** only on the ring and the inner disk. The shadow stays dark.
- **Overall look:** desaturated and slightly cool, with high dynamic range: the ring and the inner disk are near white, everything else is dim.

## 9. What the current build lacks
| Reference | Current build |
|---|---|
| Thin, sharp gas filaments with dark gaps | Soft cloudy fbm smoke |
| Comet-tail asymmetry (gas mostly left) | Fairly symmetric disk |
| Brown/amber dust on the far upper-left | Pink everywhere |
| Ring: thick, brushed concentric streaks, Doppler brightness | Thick but uniform, with faint lines |
| Wispy plumes above the ring (the lensed back) | Grey cloud arch |
| Horizon: dark maroon gradient + 3D sphere grid | Pure black + low-poly triangle wireframe |
| 10–14 orbit lines, some dotted with riders | About 4 plain lines |
| Triangular shard particles | Round stars only |
| Scanlines + film grain | None |

## 10. Motion (the reference is a still; this is our design)
- **Gas** orbits Keplerian (inner faster), and the filaments slowly shear and evolve.
- **The ring** shimmers subtly, with its Doppler-bright side fixed on the lower-left.
- **Plumes** drift. **Rider dots** travel along the orbit lines. **Shards** tumble slowly.
- **Grain** is animated, and the scanlines are static.
- Motion plays on the high tier only; lower tiers get the same picture, still.
