# Plan #3556, step 2: wide BVHs and a split view

Spec: [3556-step-2-wide-bvhs-and-split-view.md](../specs/3556-step-2-wide-bvhs-and-split-view.md)

One PR ("Part of #3556"), branch `3556-step-2-wide-bvhs`, one commit per task, tests first.

1. **Wide trees in the wrapper.** `native/tinybvh.cpp`, `src/lib/wasm/tinybvh.ts`: two tree slots over one scene, the layouts `BVH4_GPU` and `BVH8_CWBVH`, their triangle lists, level labels and walks. Tests: every builder × width keeps every triangle and agrees with TinyBVH's own hits; building one slot leaves the other alone; a tree of one triangle.
2. **Wide walks in WGSL.** `webgpu/shaders.ts` split into `webgpu/walks/` (one file per layout) and the shared parts. Before going on, a run on SwiftShader that compares hits, counters and shadows of every builder × width with the CPU.
3. **Variants and settings.** `settings.ts`, `builders.ts`: variant (builder, width, leaf limit), sides A and B, compare, divider. Tests: settings of step 1 load as side A, leaf limit with 8 boxes.
4. **Two sides in the controller and the renderers.** `bvh-lab.ts`, `cpu-renderer.ts`, `webgpu-renderer.ts`. Tests: only the changed side is built and traced; the divider only draws; a failed second tree turns Compare off.
5. **Page.** Width control, Compare switch, A/B toggle, divider, side labels, table columns. Tests: keyboard on the divider, which side the controls change, the pointer's side.
6. **E2E.** The WebGPU comparison for every width; the split view with a real drag; phone width; Firefox run locally before the push.
7. **Docs.** READMEs, the page's texts, the portfolio entry (wide BVHs, comparison).
