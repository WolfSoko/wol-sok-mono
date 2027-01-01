# Spec #3556: angular-examples, BVH playground with visualised ray tracing (TinyBVH, CPU and WebGPU)

Issue: [#3556](https://github.com/WolfSoko/wol-sok-mono/issues/3556)

## Goal

A playground in angular-examples that makes visible how a bounding volume hierarchy (BVH) speeds up ray tracing. The visitor flies around one complex scene, switches how its BVH is built, and looks at the image in layers, above all at how many steps each pixel's ray needed. TinyBVH builds the trees; the rays run on the GPU (WebGPU) or on the CPU (WebAssembly).

![Image layers of the trial: final image, steps, triangle tests, depth, normals, triangles](3556-layers.jpg)

_Rendered by the trial below with TinyBVH's SBVH, 640×360, 532,160 triangles._

## Non-goals

- A path tracer: one primary ray and one shadow ray per pixel. No global illumination, reflections or denoising.
- Building BVHs on the GPU. TinyBVH builds on the CPU in every variant.
- Animated geometry, refitting and a two-level TLAS/BLAS scene.
- Loading the visitor's own models.
- A WebGL2 renderer: without WebGPU the CPU variant takes over.

## Trial: TinyBVH in the browser (2027-01-01)

TinyBVH 1.9.2 (commit `58439efd`), a small C++ wrapper and Emscripten 6.0.13, run in Node 24 on the scene above:

- It compiles in about 5 s to one `.wasm` of 246 kB (68 kB gzipped) without any generated JavaScript. Two builds in separate folders are byte-identical.
- **Leaf trap**: TinyBVH's GPU layout (`BVH_GPU`) stores a leaf's triangle count in 7 bits and silently cuts it at 127. In a first version of the scene with more strings, the midpoint, binned, Bonsai and optimised trees lost triangles that way. With `SplitLeafs(4)` before the conversion, every builder agreed on both versions with TinyBVH's own `Intersect` on all 2,376 compared rays.
- Results with leaves of at most 4 triangles (one run, one thread; times vary by machine):

| Builder               | Build    | SAH cost | Steps per ray | Triangle tests per ray |
| --------------------- | -------- | -------- | ------------- | ---------------------- |
| Midpoint split        | 167 ms   | 374      | 181           | 367                    |
| Binned SAH            | 279 ms   | 510      | 359           | 1,211                  |
| Full-sweep SAH        | 493 ms   | 100      | 63            | 120                    |
| H-PLOC                | 294 ms   | 133      | 153           | 109                    |
| Bonsai                | 175 ms   | 120      | 83            | 171                    |
| Bonsai, optimised     | 2,046 ms | 115      | 72            | 165                    |
| SBVH (spatial splits) | 334 ms   | 65       | 36            | 14                     |

![Steps per pixel for six builders on the same view](3556-builders.jpg)

_Same view, same colour scale (0–160 steps)._ The long diagonal strings of the harp are the hard case: their boxes are large and mostly empty. That makes the differences much larger than in an everyday scene, and the page says so.

### Why binned SAH loses to the midpoint split here

Checked before building on the numbers (steps per ray, same view, 640×360):

| Builder                     | No harp | Harp, leaves as built | Harp, at most 4 per leaf |
| --------------------------- | ------- | --------------------- | ------------------------ |
| Midpoint split              | 81      | 109                   | 181                      |
| Binned SAH                  | 28      | 73                    | 359                      |
| Binned SAH, scalar, 8 bins  | 28      | 68                    | 318                      |
| Binned SAH, scalar, 32 bins | 32      | 53                    | 97                       |
| Full-sweep SAH              | 31      | 43                    | 63                       |
| Bonsai                      | 27      | 48                    | 83                       |
| SBVH (spatial splits)       | 28      | -                     | 36                       |

(The column without the harp also has at most 4 triangles per leaf; "-" was not measured.)

The wrapper's configuration is right: TinyBVH's scalar reference builder behaves the same with 8 bins. The strings all pass the middle of the temple, so their centres share the same few bins. With only 8 bins per axis no cut looks worth its cost, and the builder leaves hundreds of strings in one huge leaf. With 32 bins the effect nearly disappears; TinyBVH's fast SIMD builder, which the page uses, always has 8. Cutting those leaves down to 4 then adds steps without saving triangle tests, since the strings' boxes overlap. Without the harp, binned SAH is among the best. The page says this at the builder and lets the visitor switch the harp off and choose the leaf limit (4, 16 or as built).

### Confirmed while building

- The WGSL tracer on SwiftShader equals the CPU tracer in every hit, counter and shadow for all seven builders (57,600 pixels each), and the drawn layers differ by at most 1 of 255.
- A module worker in the lib works in the shell's Native Federation production build, so no fallback was needed.

## Decisions

### D1: Our own WASM build, committed

No package fits. `tinybvh` is not on npm. `@pmndrs/bvh` (MIT, TinyBVH 1.9.1) exposes TinyBVH's default builder and H-PLOC in one GPU layout of its own, so most variants would be missing.

- The wrapper `tinybvh.cpp`, the built `tinybvh.wasm` and a manifest (TinyBVH commit, Emscripten version, flags, SHA-256 of the headers, the wrapper and the `.wasm`) are committed.
- `tools/tinybvh/build-wasm.mjs` rebuilds it: it fetches the pinned headers and Emscripten, checks their hashes and compiles. It runs by hand.
- **CI does not compile C++.** That would download about 310 MB of Emscripten for a file that rarely changes. CI runs a spec that fails when the wrapper or the `.wasm` no longer match the manifest, and specs that load the real `.wasm` in Node.

### D2: Two libraries, as the fluid simulation has

- **Core** `libs/features/bvh-lab`, `@wolsok/feat-shared-bvh-lab`, tag `feat-shared` (lint bans Angular and RxJS there): scene, camera, WASM access, both renderers, layers.
- **Page** `libs/features/lazy/bvh-lab`, `@wolsok/feat-lazy-bvh-lab`, tag `feature:lazy`: the Angular Material page, lazy route `bvhPlayground`.

### D3: The scene is generated, not loaded

A seeded "temple of knots": fluted colonnades with arches, a twisted golden torus knot inside a harp of diagonal strings, two Menger sponges, spheres, tiles and 60,000 blades of grass. Code instead of model files means no download, no asset licence and a free choice of size: about 110,000, 530,000 (default) and 1,000,000 triangles. On small or coarse-pointer devices the default is the smallest. A switch removes the harp, so its effect on each builder shows.

### D4: BVH variants

Step 1 offers the seven builders of the table, all in TinyBVH's 64-byte `BVH_GPU` layout (two child boxes per node), so the only difference is the tree. Step 2 adds the wide layouts `BVH4_GPU` and `BVH8_CWBVH`. Each variant carries one sentence on how it works. Every variant runs on GPU and CPU.

Every tree is split to at most 4 triangles per leaf by default, or 16, or 127 ("as built", the most the layout can count; see the trap above). The limit is a choice on the page, since it changes the numbers of builders that prefer larger leaves.

### D5: What counts as a step

- **Step**: one inner node fetched from memory. In step 1 each step tests two child boxes.
- **Triangle test**: one ray-triangle intersection test.
- Only the primary ray counts; the shadow ray does not.

Both counters sit in our own traversal code, written once in WGSL and once in C++ with the same order of visits. A spec compares both with TinyBVH's own hit distances.

### D6: Image layers

| Layer          | Shows                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------- |
| Final image    | Sunlight, sky light and hard shadows                                                        |
| Steps          | Nodes visited per pixel, as a heatmap                                                       |
| Triangle tests | Triangles tested per pixel, as a heatmap                                                    |
| BVH level      | The hit triangle's box at a chosen tree level, one colour per box; a slider picks the level |
| Depth          | Distance to the hit                                                                         |
| Normals        | Surface direction as colour                                                                 |
| Triangles      | One colour per triangle                                                                     |

Heatmaps have a legend with numbers and an adjustable maximum. A slider blends any layer over the final image. Pointing at a pixel shows its steps, triangle tests and distance. Switching layers does not trace again: each pixel keeps its hit and counters.

### D7: GPU and CPU

- **WebGPU**: a compute shader traces into a per-pixel buffer, a second pass turns it into the chosen layer. It re-renders only when something changed.
- **CPU**: the C++ traversal in the worker, at a smaller resolution, filling the image row by row so that slow trees stay usable and a camera move cancels the old image.
- The visitor can switch between them. Without WebGPU, or after the device is lost, the CPU takes over and a note says why.
- Building and CPU tracing run in a Web Worker, so the page never freezes.

### D8: Numbers per variant

Build time, SAH cost, node count, memory, average and highest steps, and rays per second. GPU ray rates use timestamp queries where the device has them and are otherwise left out, not estimated. Variants visited so far stay in a small table for comparison.

### D9: Delivery in three steps, one PR each

1. **Playground** (usable on its own): everything above except what steps 2 and 3 name.
2. **Wide BVHs and comparison**: `BVH4_GPU` and `BVH8_CWBVH`, and a split view of two variants with a draggable divider.
3. **Follow one ray**: click a pixel and step through its traversal in a 3D view of the boxes, forwards and back.

### D10: Credits

The page names TinyBVH (Jacco Bikker, MIT) with a link, and the talk "The State of the BVH" as the inspiration. The MIT licence text ships next to the `.wasm`, with Emscripten's.

## Page

A large canvas with an overlay: GPU/CPU badge, steps and triangle tests under the pointer, fullscreen. Layers sit as a button row right at the canvas, the legend below it. Next to it (below on phones): builder list with its one-line explanation, numbers, scene size and harp, GPU/CPU. Drag to orbit, wheel or pinch to zoom, three saved views.

## Acceptance (step 1)

1. `/bvhPlayground` opens from the navigation and is in the sitemap, the SEO spec and the portfolio's `EXPERIMENTS`.
2. All seven builders can be switched on the same scene and show their numbers.
3. TinyBVH's trees render on WebGPU and on the CPU; both give the same hits and the same counters for the same rays, apart from pixels at edges where rounding differs (at most 0.5 %).
4. The steps layer shows steps per pixel with a legend; all seven layers can be switched.
5. Without WebGPU the page renders on the CPU and says so.
6. TinyBVH's licence and source are named on the page.
7. The page stays responsive while a tree is built.
8. Build budgets pass. A needed raise of `allScript` is a commit of its own with the measured size (ADR 0014).
9. A check on a real GPU is recorded in the PR. This session has none, so the user does it or agrees to do it after the release. Status on 2027-01-01: checked off by the user after the release, no details given.

## Open questions

- None blocking. Names, colours and the scene's details can change in review.
