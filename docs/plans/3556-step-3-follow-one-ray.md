# Plan #3556, step 3: follow one ray

Spec: [3556-step-3-follow-one-ray.md](../specs/3556-step-3-follow-one-ray.md)

One PR, branch `3556-step-3-follow-a-ray`, one commit per task, tests first. The issue stays open for [steps 4 and 5](3556-steps-4-and-5.md).

1. **Left over from step 2** (done on the branch): GPU parts cut across as well, `nextTile` in `renderer.ts` with its tests; the fullscreen e2e waits for the drawer.
2. **Recording.** `native/tinybvh.cpp`: the walks take a recorder that does nothing while tracing. `wasm/tinybvh.ts`, `worker/`: `record(side, ray)`. Tests: every builder × width records the steps, tests and hit the tracer counts; a ray that misses; the longest ray; and tracing is not slower than before.
3. **Ray and camera.** `src/lib/ray/`: the recorded walk as data, the text of a step, the side view, staying close to a box, projecting boxes and cutting them at the camera. Tests: start and hit lie in the picture from every view and shape; a box around the camera.
4. **Controller.** `bvh-lab.ts`: pick, record again on a new variant, close on a new scene, both sides with Compare. Tests with fakes.
5. **Overlay.** `ray/ray-overlay.ts`: a 2D canvas over the picture, sharp on dense screens, split at the divider.
6. **Page.** Click against drag in `orbit-input.ts`; a step bar below the picture, and over it in fullscreen; legend; reduced motion. Tests: keyboard, play and stop, the bar in fullscreen.
7. **E2E.** Pick a pixel, step, play, compare; desktop, phone and fullscreen; Chromium and Firefox before the push.
8. **Docs.** READMEs, page texts, portfolio entry, screenshots in the PR.
