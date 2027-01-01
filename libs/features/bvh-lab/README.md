# feat-shared-bvh-lab

The BVH playground without a framework: a generated scene, TinyBVH as
WebAssembly in a worker, a ray tracer on WebGPU and one on the CPU, and the
image layers. The Angular page is `feat-lazy-bvh-lab`.

- `BvhLab` (`createBvhLab`) keeps the picture up to date with the settings and
  the camera, one job at a time. Side A always shows; side B is the second
  variant of the split view.
- `native/` holds the C++ wrapper `tinybvh.cpp`, the built `tinybvh.wasm`, its
  licences and `manifest.json`. After a change to the wrapper run
  `node tools/tinybvh/build-wasm.mjs`; `--check` rebuilds and compares. CI
  compiles no C++, a spec compares the hashes with the manifest.
- `ray/` follows one ray: the walks in `native/tinybvh.cpp` report to a recorder,
  `readWalk` turns that into steps, `lookFromTheSide` finds a camera beside the
  ray with little in the way, `outOfTheWall` frees one that was turned into
  something, and `drawRays` draws the boxes over the picture.
- Two pairs of files say the same in two languages and change together: the
  traversal in `native/tinybvh.cpp` and `webgpu/walks.ts` (one walk per layout), and the shading in
  `shade.ts` and `webgpu/shaders.ts`. `bvh-playground-webgpu.spec.ts` compares the numbers of every builder and the pixels of four layers.

Spec: `docs/specs/3556-angular-examples-bvh-playground-with-visualised-ray-tracing-tinybvh-cpu-and-webgpu.md`.

Run `npx nx test feat-shared-bvh-lab` for the unit tests.
