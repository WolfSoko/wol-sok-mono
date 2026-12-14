# Plan #3442: angular-examples, configurable real-time fluid simulation (WebGL2/WebGPU)

Spec: [docs/specs/3442-angular-examples-configurable-real-time-fluid-simulation-webgl2-webgpu.md](../specs/3442-angular-examples-configurable-real-time-fluid-simulation-webgl2-webgpu.md)

One PR, branch `3442-fluid-simulation`, one commit per task. Each task is written test first; before each commit `npx nx format:write` and `npx nx affected -t lint,lint-templates,test,typecheck-specs`. WebGPU types come from TypeScript 6's DOM lib, so no dependency changes (the lockfile stays as it is).

## 1. Core library scaffold and configuration

- Files: `libs/features/fluid-sim/` (`project.json` with tag `feat-shared` and a Jest `test` target, `package.json`, `tsconfig*.json`, `jest.config.ts`, `README.md`), alias in `tsconfig.base.json`; `src/lib/config.ts` (`FluidConfig`, ranges, `defaultFluidConfig(device)`, `normalizeFluidConfig`), `src/lib/color.ts` (hex parsing, palette and rainbow sampling), `src/lib/presets.ts` (`FLUID_PRESETS`).
- Tests: `config.spec.ts` (clamping, unknown keys, bad enums/colours, device defaults), `color.spec.ts`, `presets.spec.ts` (each preset normalises to itself, unique names).
- Commit: `feat(feat-shared-fluid-sim): fluid configuration, colours and presets`

## 2. Step plan, grid sizes and backend selection

- Files: `src/lib/step-plan.ts` (`planStep(config)`, `FluidPass`), `src/lib/grid.ts` (`gridSize(resolution, width, height)`), `src/lib/backend.ts` (`FluidBackend` interface, `selectBackend`, `FluidUnsupportedError`).
- Tests: `step-plan.spec.ts` (passes skipped at 0, iteration counts, order), `grid.spec.ts` (portrait/landscape, short side), `backend.spec.ts` (auto prefers WebGPU, forced preferences, nothing available).
- Commit: `feat(feat-shared-fluid-sim): step plan, grid sizes and backend selection`

## 3. Pointer input and ambient splats

- Files: `src/lib/splats.ts` (`Splat`, colour picking per mode), `src/lib/pointer-input.ts` (`attachPointerInput`, pure tracker `PointerTracker`), `src/lib/ambient-splats.ts` (scheduler with injected random).
- Tests: `pointer-input.spec.ts` (move → splat with force from delta, multi-pointer, tap burst, detach removes listeners), `ambient-splats.spec.ts` (rate 0 → none, rate → expected count over time).
- Commit: `feat(feat-shared-fluid-sim): pointer input and ambient splats`

## 4. Simulation loop with a fake backend

- Files: `src/lib/fluid-simulation.ts` (`FluidSimulation`: loop on an injected frame scheduler, dt clamp, resize from canvas size and `maxPixelRatio`, splat queue, `updateConfig`, `start`/`stop`/`destroy`, frame rate, `onError`), `src/lib/create-fluid-simulation.ts` (probing and creating the backend).
- Tests: `fluid-simulation.spec.ts` with a recording fake backend (config change reaches the next step, resolution change reallocates, splats applied once, stop/destroy, dt clamp, error stops the loop).
- Commit: `feat(feat-shared-fluid-sim): simulation loop`

## 5. WebGL2 backend

- Files: `src/lib/webgl2/shaders.ts` (GLSL ES 3.00 per pass + display), `src/lib/webgl2/webgl2-backend.ts` (programs, half-float ping-pong targets, passes, display, context loss).
- Tests: `webgl2/shaders.spec.ts` (a shader for every `FluidPass`, `#version 300 es` header); runtime checked in e2e (task 9).
- Commit: `feat(feat-shared-fluid-sim): WebGL2 backend`

## 6. WebGPU backend

- Files: `src/lib/webgpu/shaders.ts` (WGSL compute per pass + display render shader), `src/lib/webgpu/webgpu-backend.ts` (device, `rgba16float` storage textures, bind groups, compute passes, render pass, device loss).
- Tests: `webgpu/shaders.spec.ts` (a shader for every `FluidPass`, entry points named as the backend expects); runtime checked by hand (and in e2e where headless WebGPU runs).
- Commit: `feat(feat-shared-fluid-sim): WebGPU backend`

## 7. Page library

- Files: `libs/features/lazy/fluid-sim/` (scaffold like `feat-lazy-web-gl`, tag `feature:lazy`), alias in `tsconfig.base.json`, selector prefix in `eslint.config.mjs`; `src/lib/fluid-sim.component.{ts,html,scss}` (canvas, overlay, panels), `src/lib/fluid-settings.store.ts` (signals, load/store through `@wolsok/utils-browser-storage`), `src/lib/fluid-controls/…` (panel components if the template grows), `src/lib/fluid-canvas.directive.ts` or a host that creates/destroys the simulation and pauses off-screen.
- Tests: `fluid-settings.store.spec.ts` (load, normalise, store, reset, preset keeps quality), `fluid-sim.component.spec.ts` with a fake `createFluidSimulation` (slider change → `updateConfig`, backend change recreates, unsupported → message).
- Commit: `feat(feat-lazy-fluid-sim): fluid simulation page`

## 8. Route, SEO and portfolio

- Files: `apps/angular-examples/src/app/app-routing.ts` (route `fluidSim`), `apps/angular-examples/src/sitemap.xml`, `apps/angular-examples/src/app/core/seo.service.spec.ts`, `apps/portfolio/src/app/projects.ts` (`EXPERIMENTS` entry, both languages).
- Tests: `seo.service.spec.ts`, portfolio `app.component.spec.ts`, angular-examples app spec.
- Commit: `feat(angular-examples): fluid simulation example`
- If the production build's `allScript` budget fails for the new lazy chunk: a separate `perf(angular-examples): ...` commit raising the baseline by the measured chunk size.

## 9. E2E

- Files: `apps/angular-examples/e2e/fluid-sim.spec.ts`, `apps/angular-examples/e2e/po/fluid-sim.page.ts`.
- Tests: opens with WebGL2 on SwiftShader, no console errors, the canvas changes after a drag, a setting change keeps it running and is kept after reload; a WebGPU case only if headless WebGPU runs in CI's Chromium.
- Commit: `test(angular-examples): fluid simulation e2e`
