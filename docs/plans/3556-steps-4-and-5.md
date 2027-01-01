# Plan #3556, steps 4 and 5: bounding boxes, then better light

Specs: [step 4](../specs/3556-step-4-show-the-bounding-boxes.md), [step 5](../specs/3556-step-5-better-light.md). One PR each; the PR of step 5 closes #3556. Tests first in every task.

## Step 4, branch `3556-step-4-bounding-boxes`

1. **Boxes of a level.** `native/tinybvh.cpp`, `wasm/tinybvh.ts`: `boxes(side, level)` for the three layouts, with the labels of the level layer. Tests: every builder × width, the triangles of a label lie in its box, the limit.
2. **Controller.** `settings.ts`, `bvh-lab.ts`, `worker/`: the switch, boxes per side, recorded again with a new tree or level.
3. **Drawing.** `src/lib/boxes/`: edges cut into pieces, faint where hidden. Tests with a small depth picture.
4. **Page.** Switch, slider up to the tree's depth, number of boxes, overlay. E2E with Compare and in fullscreen.

## Step 5, branch `3556-step-5-better-light`

1. **Materials and lights as data**, shared by both renderers; balls with new materials.
2. **The path in C++** with a fixed random sequence. Tests: energy never grows, glass bends the right way, a shadowed point gets no sun, 0 bounces.
3. **The path in WGSL**, compared with the CPU on SwiftShader by averages before any page work.
4. **Adding up passes** in both renderers and the controller: start again, limit, idle, short parts.
5. **Page**: light, bounces, sun, lamps, passes; layer "All steps"; table.
6. **E2E**, load with 1 million triangles, screenshots, docs.
