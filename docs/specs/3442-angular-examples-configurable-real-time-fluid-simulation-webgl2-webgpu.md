# Spec #3442: angular-examples, configurable real-time fluid simulation (WebGL2/WebGPU)

Issue: [#3442](https://github.com/WolfSoko/wol-sok-mono/issues/3442)

## Goal

A real-time fluid simulation on the GPU, shown as a new example in angular-examples. Pointer and touch input stir coloured dye through a velocity field, and the page offers presets and live controls for colours and fluid behaviour. The simulation core is a framework-free module, so a later Android app (live background, visual effects) can embed it without Angular.

## Non-goals

- The Android integration itself (live wallpaper, WebView wrapper, TWA). This issue only prepares the portable core and describes how it can be embedded (see "Embedding later").
- Post-processing beyond shading: no bloom, sun rays or blur passes. They can come in a follow-up once the base runs well on phones.
- Automatic quality scaling at runtime (lowering the resolution when the frame rate drops). The page shows the frame rate and offers the quality settings; mobile defaults are chosen to run smoothly.
- A standalone npm package or bundle of the core. The core lives in the workspace as a library; publishing it is a follow-up when the Android app needs it.
- Sharing settings by URL.

## Decisions

### D1: Two libraries, a framework-free core and a lazy Angular page

- **Core**: `libs/features/fluid-sim`, project `feat-shared-fluid-sim`, alias `@wolsok/feat-shared-fluid-sim`, tag `feat-shared`. The `feat-shared` constraint in `.oxlintrc.json` already bans `@angular/*`, `rxjs` and `@ngrx/*` imports, so "the core imports nothing from Angular" is enforced by lint, not by convention. It depends on nothing outside the browser's own APIs.
- **Page**: `libs/features/lazy/fluid-sim`, project `feat-lazy-fluid-sim`, alias `@wolsok/feat-lazy-fluid-sim`, tag `feature:lazy`, prefix `feat-lazy-fluid-sim`. It wraps the core in an Angular Material page.
- Why not app code: CLAUDE.md asks to keep domain logic in libs. Why not a remote: a remote needs its own federation config, hosting, manifest entries and a deploy for one page; a lazy route in the shell gives the same load-on-demand behaviour without that cost.

### D2: Route `fluidSim` in the shell

A lazy route `fluidSim` in `APP_ROUTES` (`loadComponent` of the page component), with link text "Fluid simulation (WebGPU / WebGL2)" and a `data.description`. It goes into `src/sitemap.xml`, `seo.service.spec.ts` and the portfolio's `EXPERIMENTS`, as CLAUDE.md requires for every new page.

### D3: Same algorithm and same features on both backends

The simulation is the classic "stable fluids" scheme on a grid: semi-Lagrangian advection, vorticity confinement, implicit viscosity, a Jacobi pressure solve and projection, with dye advected by the velocity field. One step is a fixed order of passes, built by a pure function `planStep(config)` the core shares between backends:

1. `curl` → `vorticity` (only when vorticity > 0)
2. `diffuse` × N (only when viscosity > 0): implicit viscosity by Jacobi iterations
3. `divergence` → `pressure-decay` → `pressure` × `pressureIterations` → `gradient-subtract`
4. `advect-velocity` → `advect-dye`

Splats (pointer input and ambient splats) are applied before the step; `display` draws the dye with optional shading afterwards.

Each backend implements the same passes:

- **WebGL2**: fragment shaders (GLSL ES 3.00) rendering into half-float textures (`RGBA16F`, needs `EXT_color_buffer_float` or `EXT_color_buffer_half_float`; half floats filter linearly in WebGL2 itself).
- **WebGPU**: WGSL compute shaders writing `rgba16float` storage textures, and a render pass drawing the dye to the canvas in the preferred canvas format.

Both backends offer exactly the same settings, so the page has one set of controls and the acceptance holds on either. Which grids each pass reads and writes is one shared `KernelGraph`; a backend only runs a kernel (`dispatch`) and allocates grids, so the two cannot drift apart. Parity is checked by spec: both backends have a shader for every kernel of the graph.

### D4: Backend detection and fallback

`createFluidSimulation(canvas, { backend, config })` takes a preference `'auto' | 'webgpu' | 'webgl2'`:

- `auto` tries WebGPU first (`navigator.gpu`, an adapter and a device), then WebGL2 (a context and a renderable half-float format).
- `webgpu` / `webgl2` try only that one, so the page can force a path (useful to compare and to test the fallback).
- When nothing works it rejects with `FluidUnsupportedError`, and the page shows a message instead of the canvas.
- A lost WebGPU device or WebGL context stops the loop and reports it through an `onError` callback; the page shows the message and offers "Restart".

The order of backends is a pure function (`backendOrder`), and creation with its fallback is tested with fake backend factories, without a GPU.

### D5: Configuration, live

All settings are one plain object `FluidConfig`; `simulation.updateConfig(partial)` applies a change on the next frame without recreating anything, except the backend preference, which recreates the simulation (the page does that on change). Resolution changes reallocate the textures in place (the dye is cleared).

| Group       | Setting               | Range / values                                                                     |
| ----------- | --------------------- | ---------------------------------------------------------------------------------- |
| Colour      | `colorMode`           | `palette`, `rainbow`, `single`                                                     |
|             | `palette`             | 1–8 hex colours (`single` uses the first)                                          |
|             | `colorCycleSpeed`     | 0–2 (how fast new splats walk through the palette or hue circle)                   |
|             | `brightness`          | 0.1–2                                                                              |
|             | `background`          | hex colour                                                                         |
|             | `shading`             | on/off (fake lighting from the dye gradient)                                       |
| Fluid       | `vorticity`           | 0–60                                                                               |
|             | `viscosity`           | 0–1                                                                                |
|             | `velocityDissipation` | 0–4 per second                                                                     |
|             | `dyeDissipation`      | 0–4 per second                                                                     |
|             | `pressure`            | 0–1 (share of the last pressure kept between frames)                               |
|             | `pressureIterations`  | 4–60                                                                               |
| Interaction | `splatRadius`         | 0.01–1: the splat fades to 1/e at 0.1·√(value·max(1, aspect)) of the canvas height |
|             | `splatForce`          | 500–20 000                                                                         |
|             | `ambientSplatRate`    | 0–5 splats per second (0 off; the live-background mode)                            |
| Quality     | `simResolution`       | 32, 64, 128, 256 (velocity grid, short side)                                       |
|             | `dyeResolution`       | 128, 256, 512, 1024, 2048 (dye grid, short side)                                   |
|             | `maxPixelRatio`       | 0.5–3 (caps `devicePixelRatio` for the canvas)                                     |

`normalizeFluidConfig(value: unknown)` turns any input (a partial object, a stored value of an older version, garbage) into a valid `FluidConfig`: unknown keys dropped, numbers clamped, enums and colours checked, missing values from the defaults. Every way into the core goes through it.

### D6: Presets

Presets are named `FluidConfig` values in the core (`FLUID_PRESETS`), so the Android app gets them too: **Ink** (default), **Aurora**, **Lava**, **Ocean**, **Neon**, **Smoke** and **Calm background** (slow ambient splats, low dissipation: meant as a live background). Picking a preset in the page replaces all settings except the quality group, which stays as the device needs it.

### D7: Mobile performance

- Defaults depend on the device: on a coarse pointer or a small screen (`matchMedia('(pointer: coarse)')`, short side under 768 px) the defaults are `simResolution` 128, `dyeResolution` 512, `maxPixelRatio` 1.5; elsewhere 128, 1024, 2. The page's quality settings override them.
- Half-float textures everywhere, a velocity grid separate from (and smaller than) the dye grid, and no work for passes switched off (vorticity 0, viscosity 0).
- The loop stops when the canvas leaves the viewport (`IntersectionObserver` in the page) and when the page is hidden (`requestAnimationFrame` pauses by itself); `dt` is clamped to 1/30 s so a resumed tab does not explode.
- The page shows the frame rate, so a too-slow setting is visible.

### D8: Settings kept in the browser

The page keeps the last settings and the backend preference in `localStorage` under `fluid-sim.settings` through `@wolsok/utils-browser-storage` (`readStoredJson`/`writeStoredJson`, as CLAUDE.md requires), read back through `normalizeFluidConfig`. "Reset" goes back to the device defaults with the Ink preset. "Copy settings" puts the settings as JSON on the clipboard, which the Android app can take as its configuration later. The privacy policy already names browser storage for the examples; no new service is added.

### D9: Pointer and touch input

`attachPointerInput(canvas, simulation)` (core) listens to pointer events (mouse, pen and touch alike, with `touch-action: none` on the canvas), tracks every active pointer on its own (multi-touch), and turns each move into a splat at the pointer's position with a force from its movement and a colour from the colour mode. A tap without movement drops a burst of dye. It returns a function that removes the listeners. The pure part (event → splat) is tested with synthetic events.

### D10: Embedding later

The core is plain TypeScript with no dependencies, driving an `HTMLCanvasElement`: the Android app can load it in a WebView page (or the existing TWA approach) that creates the canvas, calls `createFluidSimulation` with a preset or a copied configuration and `attachPointerInput` for touch. A live wallpaper would use a WebView-backed `WallpaperService`; that integration is out of scope here.

## Page

- A large canvas (full width of the content area) with an overlay bar: backend badge ("WebGPU" / "WebGL2"), frame rate, buttons "Pause"/"Play", "Random splats" and "Fullscreen" (fullscreen on the canvas container, the live-background look).
- Below it the controls in Material expansion panels: Presets (one button per preset), Colours, Fluid, Interaction, Quality (with the backend preference), and the actions "Reset" and "Copy settings".
- Sliders are `mat-slider`, toggles `mat-slide-toggle`, choices `mat-button-toggle-group` or `mat-select`, colours a native `input type="color"` (as the loading wave playground's picker), palette swatches with add/remove.
- When the chosen backend does not run, a message covers the canvas; the controls stay, so a forced backend can be switched back. When the GPU stops a running simulation, the message offers "Restart".

## Acceptance

1. The route `/fluidSim` opens in angular-examples and shows the fluid running in real time (the frame rate counts up, the canvas changes over time).
2. It runs with WebGPU where available and with WebGL2 where only WebGL2 is: forcing either backend in the Quality panel shows it in the badge and runs; `auto` picks WebGPU first.
3. Dragging with a mouse or a finger stirs the fluid (dye appears along the drag).
4. Changing a colour/palette or a fluid-behaviour setting changes the running simulation right away, without a reload (`updateConfig` reaches the backend on the next frame).
5. The core (`feat-shared-fluid-sim`) imports nothing from Angular (enforced by the `feat-shared` lint constraint).
6. On a mid-range phone browser the default mobile settings stay smooth (manual check on a real device, noted in the PR, since CI has no GPU).
7. Settings survive a reload; "Reset" restores the defaults.
8. The page is in the sitemap, the side navigation, `seo.service.spec.ts` and the portfolio's `EXPERIMENTS`; build budgets pass (a raise of `allScript` for the new lazy chunk only in its own `perf(angular-examples): ...` commit, with the size in the PR).

## Tests

- Core unit tests (Jest): `normalizeFluidConfig`, presets (each normalises to itself), colour helpers, grid sizes, `planStep`, `selectBackend`, pointer input → splats, ambient splat scheduler, the simulation loop with a fake backend (config changes reach the backend, resize, stop/destroy), and backend pass coverage (every pass has a shader in both backends).
- Page unit tests (Jest): settings load/store through storage, a slider change calls `updateConfig`, preset pick, reset, fallback message when creation fails.
- E2E (Playwright, Chromium on SwiftShader): the page opens with the WebGL2 backend and no console errors, the canvas changes after a drag, a setting change keeps it running. WebGPU in CI only if SwiftShader's WebGPU runs headless there; otherwise the WebGPU path is checked by hand in a desktop Chrome and noted in the PR.

## Open questions

- None blocking. Link text and preset names can be changed in review.
