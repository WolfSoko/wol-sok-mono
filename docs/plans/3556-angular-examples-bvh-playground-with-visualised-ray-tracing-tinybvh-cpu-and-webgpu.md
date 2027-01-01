# Plan #3556: BVH playground, step 1

Spec: [docs/specs/3556-…md](../specs/3556-angular-examples-bvh-playground-with-visualised-ray-tracing-tinybvh-cpu-and-webgpu.md)

One PR ("Part of #3556"), branch `3556-bvh-playground`, one commit per task, each test first. Before each commit: `npx nx format:write` and lint, tests and type checks of the touched projects. Steps 2 and 3 get their own plan when they start.

## 1. Core scaffold and the worker question

- Files: `libs/features/bvh-lab/` (like `fluid-sim`), alias in `tsconfig.base.json`.
- First check that a module worker in a lib survives the shell's Native Federation production build. If not, the worker becomes its own small esbuild entry served as an asset. (It does; the fallback was not needed.)
- Commit: `feat(feat-shared-bvh-lab): core library scaffold`

## 2. TinyBVH as WASM

- Files: `libs/features/bvh-lab/native/` (`tinybvh.cpp`, `tinybvh.wasm`, `manifest.json`, licences), `tools/tinybvh/build-wasm.mjs`, `src/lib/wasm/tinybvh.ts`.
- Tests: manifest hashes match; every builder's tree covers every triangle, has leaves of at most 4 and agrees with TinyBVH's own hits; counters of a hand-built tiny scene.
- Commit: `feat(feat-shared-bvh-lab): TinyBVH compiled to WebAssembly`

## 3. Scene and camera

- Files: `src/lib/scene/` (one file per part, `temple-scene.ts`), `src/lib/camera.ts`.
- Tests: same seed gives the same triangles, sizes per detail level, no NaN or degenerate triangles, harp switch, orbit and zoom limits, rays through the corners.
- Commit: `feat(feat-shared-bvh-lab): generated temple scene and orbit camera`

## 4. Layers and builders as data

- Files: `src/lib/builders.ts`, `src/lib/layers.ts`, `src/lib/heatmap.ts`, `src/lib/stats.ts`, `src/lib/settings.ts` (normalised like `FluidConfig`).
- Tests: legend values, colour scale ends, statistics, broken stored settings.
- Commit: `feat(feat-shared-bvh-lab): builders, image layers and statistics`

## 5. CPU renderer in the worker

- Files: `src/lib/worker/` (messages, worker, client), `src/lib/cpu-renderer.ts`.
- Tests: rows arrive in order, a new camera cancels the old image, a build error reaches the client.
- Commit: `feat(feat-shared-bvh-lab): build and trace in a worker`

## 6. WebGPU renderer

- Files: `src/lib/webgpu/` (`traverse.wgsl.ts`, `layers.wgsl.ts`, `webgpu-renderer.ts`), `src/lib/create-renderer.ts` (GPU first, then CPU).
- Tests: fallback and device loss with fakes; before the page is built on it, a run on SwiftShader that compares every builder's hits and counters with the CPU's.
- Commit: `feat(feat-shared-bvh-lab): WebGPU renderer`

## 7. Page

- Files: `libs/features/lazy/bvh-lab/` (stage, layer bar, legend, builder list, numbers, settings store), prefix in `eslint.config.mjs`.
- Tests: switching builder, layer and renderer reaches the core; the fallback note; settings survive a reload; licence link.
- Commit: `feat(feat-lazy-bvh-lab): BVH playground page`

## 8. Route, assets and portfolio

- Files: `app-routing.ts`, `sitemap.xml`, `seo.service.spec.ts`, the `.wasm` asset in `apps/angular-examples/project.json`, its content type in `apps/angular-examples-cdk/src/main.ts`, the privacy policy (the page stores its settings), `apps/portfolio/src/app/projects.ts`.
- Tests: SEO, portfolio and CDK specs; the production build with its budgets.
- Commits: `feat(angular-examples): BVH playground example`; a budget raise, if needed, as `perf(angular-examples): …`

## 9. E2E

- Files: `apps/angular-examples/e2e/bvh-playground.spec.ts` and its page object.
- Tests: CPU path renders, builders and layers change the image, legend visible, no script errors; the WebGPU path on SwiftShader, read back and compared with the CPU's hits and counters.
- Commit: `test(angular-examples): BVH playground e2e`
