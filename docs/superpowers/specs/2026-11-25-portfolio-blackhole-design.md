# Portfolio v1: black-hole site (three.js, GitHub Pages)

## Context

The freelancing plan (`../PLAN.md`, Phase 2) needs a portfolio site that wins first clients from seniors and alumni, using sat-drive and the Maruti Suzuki internship as proof. The user wants it to stand out: an animated black hole hero (inspiration: SLX Management screenshot: particle accretion disk, dark wireframe sphere, starfield, thin uppercase nav, big light headline bottom-left). Each nav item gets its own cinematic transition. The house rule still applies: launch v1 in about 2 weeks, and evidence (projects, internship) beats polish, so the content must work even with no 3D at all.

`portfolio/` is currently the untouched `bun init` React template (`src/App.tsx`, `APITester.tsx`, `index.ts` dev server, `frontend.tsx`, `index.html`). There is no git remote yet.

## Decisions (from the brainstorm)

- **Rendering: hybrid (C).** Every device gets a particle accretion disk around a dark sphere. Strong GPUs also get a screen-space lensing/distortion pass (the Interstellar arch) and a fast spin.
- **Services → warp starfield.** The disk particles fade out while star streaks rush past the camera, then the Services panel appears.
- **Portfolio → dive.** The camera flies into the hole's center, fades to black, and the projects appear.
- **Clients → warp, like Services.** It shows *experience* (Maruti Suzuki internship, sat-drive team work, honestly labelled), then a "Work with me" block (how I work, the SOW, contact). Real testimonials replace the experience part later.
- **Hosting:** static build on GitHub Pages for now. Vercel or S3 later.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Stylized particles only | Cheap, scales well, matches the inspo; no film-style lensing | The fallback tier of C |
| B | Full ray-marched lensing shader | Real Gargantua look; heaviest; warp and dive each need separate shader work | Rejected: too risky for the 2-week window |
| **C** | **A for everyone + lensing pass on strong GPUs** | Film look where the GPU can afford it, with a single rendering system | **Chosen** |

## Goals / non-goals / anti-goals

- **Goals:** hero black hole with tiered quality; three transitions (warp, dive, warp); real HTML content for hero, services, portfolio and experience/contact; deploys to Pages.
- **Non-goals (v1):** blog, contact-form backend, CMS, analytics, custom domain, Terraform/S3 hosting, react-three-fiber.
- **Anti-goals:** copying SLX's logo, copy or name; presenting sat-drive as solo work (it needs a "My role" section and credit to collaborators); fake client logos or invented numbers; a site that is blank without WebGL; letting 3D polish push the launch past 2 weeks.

## Design

### Stack (my calls)
- Keep Bun + React 19. Add one runtime dependency, `three` (test-only dev dependencies are listed under Testing), and use its bundled `examples/jsm` postprocessing (EffectComposer, UnrealBloomPass, ShaderPass). No GSAP: a ~15-line rAF tween with easing is enough.
- Plain three.js on a fixed full-screen `<canvas>` (aria-hidden) behind the React UI. React only sends the scene a target state: `home | warp | dive`.
- Delete `APITester.tsx`, `react.svg` and the `/api/hello` routes. Keep `index.ts` as the dev server only (`"/*": index`).

### Files
- `src/scene/tier.ts`: `detectTier(): "high" | "low" | "still" | "none"`. Checks, in order:
  1. No WebGL2 gives `none`: no scene is created and the CSS fallback shows. This check always runs first.
  2. `prefers-reduced-motion` gives `still`.
  3. `WEBGL_debug_renderer_info` naming a software renderer (SwiftShader, llvmpipe) gives `low`.
  4. A touch screen or a viewport under 768px gives `low`.
  5. Otherwise `high`, then a frame-time probe over the first ~2 s downgrades to `low` if the average is under 45 fps.

  `?tier=high|low|still|none` overrides the result, for testing. If the probe downgrades the tier, the scene is rebuilt once at `low`.
- `src/scene/blackhole.ts`: `createScene(canvas, tier)` returns `{ setState(state), dispose() }`.
  - **Disk:** `Points` with attributes for radius, base angle, height and colour seed. The vertex shader computes angle = base + t·k/r^1.5 (Keplerian, so the inner disk runs faster). Colour runs from hot white-pink at the inner edge to a dim blue-grey outside. The disk is tilted about 15° toward the camera.
  - **Horizon:** a black sphere plus a faint wireframe sphere (`LineSegments` of `WireframeGeometry`), and a thin bright photon ring (torus).
  - **Background:** a sparse static starfield `Points` and a soft nebula gradient (CSS behind a transparent canvas).
  - **Warp:** a `LineSegments` starfield whose segment length and z speed scale with uniform `uWarp`. The disk fades through `uDiskFade`.
  - **Dive:** tween the camera to the hole centre, widen the FOV, raise bloom, fade to black.
  - **Lensing (high tier only):** a `ShaderPass` that pulls UVs toward the hole's projected screen centre with strength ∝ 1/dist, masked outside a radius. This bends the far side of the disk into an arch.
- `src/scene/tween.ts`: pure `tween(from, to, ms, ease)` driven by the render loop, plus `easeInOutCubic`.
- Tier table:

  | Tier | Particles | Spin | Bloom | Lensing | DPR | Transitions |
  |---|---|---|---|---|---|---|
  | high | ~60k | fast | full | on | ≤2 | animated |
  | low | ~15k | slow | half-res | off | 1 | animated, shorter |
  | still | ~15k | none (one frame) | half-res | off | 1 | crossfade only |

- `src/content.ts`: all copy lives in one place. Hero headline: "Backend developer: Python, Go, AWS". Services are placeholders for the user to edit: Go/Python APIs, AWS infra with Terraform, queues/workers, CI/CD. The sat-drive card has problem, solution, result, "My role" and collaborator credit. Experience covers Maruti Suzuki and sat-drive. Work-with-me covers the process, the SOW mention and contact links. Contact details stay as `TODO` placeholders the user fills in; no email or number is invented.
  - **Facts only the user can supply** (I mark them `TODO` and never invent them):
    - collaborator names/handles and their OK to be named
    - real sat-drive results and numbers
    - what was done at Maruti Suzuki, within any NDA
    - the public sat-drive fork URL (once its secrets check passes)
    - any extra projects
  - **Portfolio layout:** a card grid that looks right with 1 to 3 projects (PLAN asks for 2–3). sat-drive is the first card and opens a case-study view.
- `src/App.tsx`: nav (Services, Portfolio, Clients), hero, and overlay panels. State comes from `location.hash` (`#services`, `#portfolio`, `#clients`), so links are shareable and the browser back button works on Pages. A panel's close button or Esc returns to `#`.
  - The panel text is rendered for every tier (and when the scene is missing); the transition only delays its fade-in.
- `src/index.css`: dark theme, Inter-style sans for the headline, monospace uppercase letter-spaced nav (as in the inspo), and a radial-gradient CSS fallback when there is no WebGL.
- `src/index.html`: title, meta description and OG tags.
- `.github/workflows/pages.yml`: `bun install` → `bun run build` → `actions/upload-pages-artifact` (dist) → `actions/deploy-pages`.
  - Check that the built asset URLs are relative so the site works under `/<repo>/`. Add `--public-path` to the build script if they aren't.

### Left to the builder
Exact colours and particle counts, the shader constants, transition timing (aim for 1–1.5 s), copy wording beyond the placeholders, and the logo mark (simple initials, nothing like SLX's).

### Particles toggle (user request)
- The landing page has a "Particles on/off" switch in the nav corner: a real `<button aria-pressed>` with a keyboard focus ring.
- Turning it off disposes the scene and shows the same CSS fallback as tier `none`, so weak machines and anyone who finds it distracting get a fast, plain page. Transitions become crossfades.
- The choice is remembered in `localStorage` (wrapped in try/catch; the default is on).
- `?tier=` still overrides it, for tests.

### Test hooks (for e2e)
- `<html data-scene-state="home|warp|dive" data-scene-tier="…" data-particles="on|off">` is kept in sync by `App`.
- `window.__scene` (always present; read-only and harmless) exposes `{ frame, state, progress, tier }`. Selenium uses it to prove the animation runs: the frame count increases, and the transition progress goes 0→1 and ends in the right state.

## Testing (TDD: each unit's test is written and seen failing before its code)
- **Unit, `test/` dir, `bun test`:**
  - React component tests use `@happy-dom/global-registrator` (dev dependency, preloaded through `bunfig.toml` `[test] preload`) and `@testing-library/react` (dev dependency).
  - Cover:
    - `detectTier` (every branch, including no-WebGL first and the `?tier` override)
    - `tween`/easing values
    - hash → state mapping
    - the particles toggle (renders, flips `aria-pressed`, persists, survives a throwing `localStorage`)
    - panels render content for every tier
    - Esc/close returns to `#`
    - the sat-drive card shows "My role" and credit
  - The three.js scene itself is not unit-tested (happy-dom has no WebGL). Its pure math, such as the Keplerian angle and tier config lookup, goes in small exported functions that are tested.
- **E2E, `test/e2e/`, Selenium:**
  - Uses `selenium-webdriver` (dev dependency) with headless Chrome (`--use-angle=swiftshader --enable-unsafe-swiftshader`, so WebGL works without a GPU), driven by `bun test test/e2e`. Chromedriver comes from Selenium Manager (built in).
  - Run it against `bun run build` output served locally, with `bun run test:e2e`, kept separate from the fast unit run.
  - Checks:
    - The hero canvas animates: `__scene.frame` rises over 1 s, and two canvas screenshots differ.
    - Clicking Services sets `data-scene-state=warp`, progress reaches 1, and the panel becomes visible. Same for Clients.
    - Portfolio reaches the `dive` state and the panel becomes visible.
    - Back/Esc returns to `home`.
    - `?tier=still`: the frame count does not keep rising, and the panels still open.
    - The particles toggle off removes the canvas and shows the fallback, and the choice persists across a reload.
    - `?tier=none` keeps the content readable.

## Orchestration (user request)
I act as the orchestrator, using `superpowers:subagent-driven-development`. Each task goes to one implementer subagent with this design and its exact acceptance tests. I review each result (tests run, diff read) before starting the next task. Tasks that don't depend on each other run in parallel.

Tasks:
1. Test infrastructure: happy-dom preload, testing-library, selenium, scripts `test` and `test:e2e`, template cleanup.
2. `tier.ts` and `tween.ts` (TDD). Runs in parallel with 3.
3. `content.ts`, `App.tsx`, hash routing, panels, particles toggle, CSS fallback (TDD).
4. Hero scene: disk, horizon, stars, bloom; `__scene` hooks.
5. Warp, then dive transitions.
6. Lensing pass for the high tier.
7. Selenium e2e suite, which must pass against the build.
8. Pages workflow and a base-path check.

If the 2-week window gets tight, ship after task 4 or 5 and finish the rest live.

## Verification
- `bun test` (unit) and `bun run test:e2e` (Selenium) both pass, and I run both myself rather than trusting the subagents' reports.
- `bun check` passes.
- Playwright MCP screenshots of `#`, `#services`, `#portfolio` and `#clients` at `?tier=high`, `low` and `still`, on desktop and 390px mobile, as a visual check on the e2e results.
- `bun run build`, then serve `dist/` under a sub-path (e.g. `bunx serve` with a `/portfolio/` prefix) to confirm the assets load. Confirm the production build has no `import.meta.hot` crash (from `frontend.tsx`).
- Per the global CLAUDE.md, run the `coderabbit:code-review` skill on `src/` before reporting done.
- **No commits or pushes.** Report what would be committed; the user commits and sets up the GitHub remote and Pages themselves.
- Add to `tasks/lessons.md`: for UI or animation work, plan TDD unit tests in `test/` and real-browser e2e from the start; don't wait to be asked.
- Save this design to `docs/superpowers/specs/2026-11-25-portfolio-blackhole-design.md` once out of plan mode.

## Update 2026-11-25 (user feedback after first renders)
- **Look:** the hero black hole must closely match the reference screenshot. That means:
  - placement: upper-right, partly cropped by the right edge
  - horizon: pure black, with a faint lat/long grid inside
  - photon ring: thick, white-pink, all round the horizon
  - disk: a wide, wispy, smoky volumetric cloud running left, crossing in front of the ring's lower half
  - disk detail: thin elliptical orbit lines and scattered dust
  - background: muted orange, red and teal nebula glows

  Only the visual is recreated; nothing is taken from that site's name, logo or copy. The screen-space lensing pass becomes optional.
- **Particles = interactive stars.** A star layer reacts to the pointer: stars are pushed away within about 120px and spring back, with slight parallax. The Particles toggle only shows or hides this layer (`SceneHandle.setParticles`) and no longer turns the 3D scene off. With no WebGL the toggle is disabled.
- **Disk motion only on the high tier.** `TIER_CONFIG.low.spin` is 0, so the disk spins only on strong GPUs.
- The tasks were re-cut to match: Task 6 is "match the reference look", the new Task 9 is "interactive stars, toggle semantics and the downgrade probe", and Task 7 (e2e) runs last.
