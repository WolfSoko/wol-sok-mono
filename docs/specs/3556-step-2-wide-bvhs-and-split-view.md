# Spec #3556, step 2: wide BVHs and a split view

Issue: [#3556](https://github.com/WolfSoko/wol-sok-mono/issues/3556). Step 1 is the [playground](3556-angular-examples-bvh-playground-with-visualised-ray-tracing-tinybvh-cpu-and-webgpu.md); this step adds to it.

## Goal

Show what real ray tracers do after building a good tree: widen it. The visitor chooses 2, 4 or 8 boxes per node for every builder, and compares any two variants in one picture with a divider to drag.

![Sketch of the split view: binned SAH on the left, SBVH on the right, a divider between](3556-step-2-split.jpg)

_Sketch from the trial of step 1: the steps layer, one camera, one colour scale._

## Non-goals

- Following one ray through the boxes: step 3.
- More than two variants in one picture, or two different cameras.
- TinyBVH's layouts for AMD's ray tracing hardware and its CPU-only layouts.
- A frame-rate contest: the page shows rays per second where the device can measure them, and no ranking.

## Trial (2027-01-01)

TinyBVH's `MBVH<4>` and `MBVH<8>` made from step 1's trees, medium scene, first view at 320×180, average per ray:

| Builder    | 2 boxes: steps | 4 boxes: steps | 8 boxes: steps | Triangle tests (2 / 4 / 8) |
| ---------- | -------------- | -------------- | -------------- | -------------------------- |
| Midpoint   | 191            | 69             | 52             | 389 / 395 / 390            |
| Binned SAH | 387            | 152            | 123            | 1,317 / 1,332 / 1,277      |
| Full sweep | 65             | 28             | 22             | 130 / 128 / 128            |
| H-PLOC     | 167            | 40             | 24             | 122 / 119 / 121            |
| Bonsai     | 86             | 36             | 29             | 179 / 173 / 177            |
| SBVH       | 36             | 18             | 13             | 14 / 14 / 14               |

- Wider nodes need about 2 to 7 times fewer steps and nearly the same triangle tests. But each step tests more boxes: SBVH tests 73 boxes per ray with 2, 72 with 4 and 104 with 8. So fewer steps do not mean less arithmetic; they mean fewer trips to memory.
- TinyBVH's GPU layouts `BVH4_GPU` and `BVH8_CWBVH`, converted from these trees, gave no wrong distance on 4,431 compared rays per builder, with and without the harp.
- The 8-box nodes take 4 to 5 MB, against 17 to 36 MB with 2 boxes, because their boxes are stored in 8 bits per side. Triangles come on top in every layout.

The step counts come from walking the unpacked trees nearest box first. The real 8-box walk orders boxes by the ray's direction instead and has slightly larger, rounded boxes, so its final numbers will differ. See "Confirmed while building".

### Why these numbers differ from step 1's draft

The draft of step 1 gave 36, 153 and 359 steps for SBVH, H-PLOC and binned SAH with 2 boxes; here they are 36, 167 and 387. Leaf limit (4) and layout (`BVH_GPU`) are the same. What changed is the picture: the draft was measured with the trial's own camera, the released page opens with the view "Knot", which has other angles and a slightly narrower field of view, so the harp covers more of it. While building step 1 the scene also changed in details (a stepped pedestal, a more twisted knot). Builders that cope badly with the harp move most; SBVH stays. The page shows only numbers from its own walks.

### Confirmed while building

- Both wide walks run in WGSL on SwiftShader and equal the CPU's in every hit, counter and shadow: 7 builders × 3 widths × 2 views, 57,600 pixels each.
- SBVH's final steps on the page: 36.4 with 2 boxes, 14.0 with 8 (the trial's 13 visited the nearest box first).
- **Load with 1 million triangles and Compare on** (640×360): WebAssembly memory 459 to 639 MB of the 2 GB allowed; GPU buffers 150 to 174 MB, and about 60 MB more at 1920×1080.
- **Length of one GPU submission**: the release of step 2 traces a frame in parts aimed at 16 ms that at most double in size and are at least 8 rows high. With these parts the longest one measured took 1.9 s (optimised tree, 8 boxes, 1 million triangles, 640×360, on SwiftShader, which runs on the processor), and wider pictures had larger smallest parts. Step 3 cuts parts across as well, down to 2,048 pixels at any width: the longest then took 0.3 to 0.4 s, and the whole frame 16 s instead of 13. Nobody has measured it on a real graphics card.

## Decisions

### D1: Boxes per node is a choice of its own

A control "Boxes per node: 2, 4, 8" beside the builder list, so every builder combines with every width: 21 variants. The layouts are TinyBVH's own: `BVH_GPU` (step 1), `BVH4_GPU` and `BVH8_CWBVH`.

### D2: Leaf limit

`BVH8_CWBVH` holds at most 3 triangles per leaf. With 8 boxes the leaf control is off and says why. With 2 and 4 boxes it works as in step 1.

### D3: What counts

A step stays one node read from memory. A new number, **box tests per ray**, is steps times places per node. Some places are empty, so it is an upper bound, and the page says "up to". The table gets this column and a "Boxes" column; the explanation of the steps layer names it.

### D4: The walks

- WGSL: one walk per layout, as shader variants. The 8-box walk follows TinyBVH's OpenCL kernel (MIT, named in the source).
- CPU: the same walks in C++ over the same packed data, so both renderers count the same, as in step 1.
- Every layout lists its triangles in its own order. The wrapper gives each layout a list from that order to the triangle and to the tree's boxes, so shading and the BVH level layer stay as they are. The level layer shows the levels of the wide tree, which has fewer of them.

### D5: Split view

- A switch "Compare" splits the picture: variant A on the left, B on the right, each with builder, boxes per node and leaf limit. Scene, camera, layer and colour scale are shared.
- The divider moves with mouse, finger or arrow keys (a slider for screen readers). Moving it traces no rays: both pictures are complete.
- A label on each side names the variant and its average steps. The controls change the side chosen by a toggle "A / B".
- The pointer shows the numbers of the side it is on.
- Turning Compare off keeps A.

### D6: Two trees at once

The worker holds two trees over one copy of the scene, and each renderer keeps nodes and hits per side. Only the side that changed is built and traced again. If two trees do not fit in memory, whichever step runs out, the page says so and turns Compare off instead of stopping. The table's node memory leaves the triangles out, since `BVH4_GPU` stores them between its nodes and the others do not.

### D7: Two faults of step 1, reported by the user

- **The view "Colonnade" was grey**: its camera stood inside a column. It now looks along the columns from the aisle, and "From above" stands a little closer. A test traces every view at all three sizes in narrow, normal and very wide pictures: hardly anything may be closer than 1.5 units, no single material may fill the picture, and nothing may be within 1 unit of the camera.
- **No controls in fullscreen**: only the picture went fullscreen. Now the controls come along as a drawer over the picture, opened and closed by a button. It is open at once where the picture is at least 1,000 pixels wide, and closed at first on a phone, where it leaves the upper half free.

![The three views](3556-step-2-views.jpg)

![Fullscreen on a desktop, drawer open and closed](3556-step-2-fullscreen-desktop.jpg)

## Acceptance

1. Every builder runs with 2, 4 and 8 boxes per node, on WebGPU and on the CPU, and finds the same hits as TinyBVH itself.
2. WebGPU and CPU count the same steps and triangle tests for every layout.
3. The table shows boxes per node and box tests per ray.
4. In the split view two different variants show side by side with one camera; the divider works with mouse, touch and keyboard and traces nothing.
5. The final image looks the same on both sides, whatever the variants.
6. Changing one side does not rebuild the other.
7. The page stays usable on a phone-sized screen, and settings stored by step 1 still load.
8. Budgets pass; the WASM is rebuilt from source with the comparison in the PR.
9. The real-GPU check stays with the user and is named in the PR.
10. Every view shows the temple, and the controls work in fullscreen on a desktop and on a phone.

## Open questions

- None blocking.
