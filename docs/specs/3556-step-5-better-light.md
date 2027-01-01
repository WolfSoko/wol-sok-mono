# Spec #3556, step 5: better light and materials

Issue: [#3556](https://github.com/WolfSoko/wol-sok-mono/issues/3556). Asked for by the user: "ALSO improe raytracing, specular, diffuse, different lightsources, transparent, glossy, ect.", and confirmed with "go on with the bounding boxes and better raytracing".

## Goal

A final image that shows what ray tracing is for: glass, mirrors, glossy gold, a polished floor, soft shadows and coloured lamps. And what it costs: every mirror and every lamp sends more rays through the same tree, so the builders differ even more.

![Trial: the temple in the evening with glass and mirror balls, glossy gold, a polished floor and three lamps](3556-step-5-light.jpg)

_Trial over the real scene and tree: 960×540, 48 samples per pixel, traced on the CPU in a script._

## Non-goals

- Light that bounces between matt surfaces (global illumination), bright patterns below glass (caustics), textures, denoising.
- Loading other scenes or editing materials one by one.

## Decisions

### D1: Two kinds of light

A choice "Light: Simple / Full". Simple is the picture of today: one sun, hard shadows, no bounces. Full is the new one, and the default where WebGPU runs; on the CPU it starts with Simple, since Full takes many times the rays. The other layers stay as they are and show the primary rays.

### D2: Materials

Matt (diffuse) marble and grass; polished floor and slate with a clear coat, which mirrors more the flatter one looks at it; glossy metal for the knot and the strings, with a roughness; mirror balls; glass balls that bend the view and mirror at their rim. Some balls of the scene change their material for this, in both kinds of light.

### D3: Lights

The sun with soft shadows, the sky, and three coloured lamps that can be seen as glowing balls. Sun and lamps each have a switch, and a slider takes the sun from noon to evening.

### D4: It gets cleaner while you look

Each pass takes one random sample per pixel for anti-aliasing, soft shadows and gloss, and is averaged with those before. While the camera moves every picture starts again with one pass. At rest passes are added up to a limit (default 64), with the number shown, and then the GPU is idle. Passes keep to the short parts of step 3.

### D5: Bounces

A slider from 0 to 8, 4 at first. At 0 only direct light is left, so the visitor sees what each bounce adds.

### D6: What it costs

A new layer "All steps" shows the steps of all rays of a pixel: primary, mirrored, bent and shadow rays. The table gets rays per pixel and all steps per pixel. The step counts of the primary rays stay as they are.

### D7: GPU and CPU

Both draw the same picture with the same random numbers. Rounding differs along many bounces, so they are compared as averages over blocks of pixels, not bit by bit.

### D8: A fixed limit for the GPU

No submission may take longer than 0.3 s on SwiftShader, the emulated graphics card of the tests, whatever the bounces: with 8 bounces, 1 million triangles and Compare on, too. That is no more than the simple light needs today.

A submission therefore traces one bounce of one part of the picture. Between them the path of each pixel waits in a buffer: where it goes, how much light it still carries, what it has gathered and its random state. So a submission never holds more than one ray ahead and two shadow rays per pixel, one to the sun and one to a lamp picked at random. With Compare both sides take turns, one pass each.

The trial in WGSL on SwiftShader, 640×360, parts of 2,048 pixels, 8 bounces, 1 million triangles:

| Tree                                | Longest submission | One pass |
| ----------------------------------- | ------------------ | -------- |
| Midpoint, 2 boxes, leaves up to 127 | 93 ms              | 7.5 s    |
| Binned SAH, 8 boxes                 | 186 ms             | 22.9 s   |

In the finished page, with 1 million triangles, 8 bounces and Compare of these two trees, the longest of 3,300 submissions took 277 ms (window of 1000×900, SwiftShader).

![The trial: 16 passes, 5 bounces, traced with WebGPU](3556-step-5-trial-webgpu.jpg)

### D9: Weak graphics cards and lost ones

When a pass takes longer than 4 s, or the small one of a moving camera longer than 1 s, the page goes back to Simple and says so, unless the visitor chose Full. Compiling the shader does not count. When the GPU is lost and the CPU takes over, a choice made by the visitor stays; otherwise the CPU starts with Simple.

### D10: The middle of the pixel stays exact

Heatmaps, depth, the followed ray and the hidden lines of the boxes keep to the ray through the middle of the pixel, which Full traces besides its random samples. The ray view says that mirrored, bent and shadow rays are not followed.

### D11: What is counted

"All steps" is the average over the passes of the steps of all rays of a pixel, on a scale of its own. With Simple these are the primary and the shadow ray. Rays per second counts all rays. With Simple, glass is drawn as a bright surface with a highlight and a mirror ball mirrors the sky, as metal does today.

### D12: How GPU and CPU are compared

Both use the random generator PCG with the same start: the hash of the pixel's number and the hash of the pass. So they follow the same paths until rounding sends one another way. Compared are 8 passes of the small scene at 320×176, for three trees and the three views:

| Tree, view, bounces                | Average colour      | Pixels within 0.01 | Largest difference, blocks of 16×16 |
| ---------------------------------- | ------------------- | ------------------ | ----------------------------------- |
| SBVH, 2 boxes, Knot, 5             | equal to 4 decimals | 99.48 %            | 0.006                               |
| H-PLOC, 4 boxes, Colonnade, 8      | equal to 4 decimals | 99.62 %            | 0.003                               |
| Binned SAH, 8 boxes, From above, 3 | equal to 4 decimals | 99.90 %            | 0.001                               |

The tests ask for a difference of at most 0.02 in every block of 16×16 pixels and of 0.002 in the average. The exact comparisons of today stay and set Simple.

![The page with the full light, 64 passes on the CPU](3556-step-5-page.jpg)

## Acceptance

1. Full light shows diffuse, specular, glossy, mirrored and transparent surfaces, soft shadows and three lamps.
2. The picture gets cleaner at rest, stops at its limit, and starts again when something changes.
3. Bounces, sun and lamps can be set; with 0 bounces no mirrored or bent light is left.
4. "All steps" and the table show the cost of all rays, and it grows with the bounces.
5. GPU and CPU agree on average. Simple light looks as before, except for the balls with new materials.
6. No GPU submission takes longer than the limit of D8, measured with 8 bounces, 1 million triangles and Compare.
7. After the last pass no GPU work runs; camera, size, settings and a new tree start it again. A test covers both.
8. Keyboard, screen reader labels and reduced motion work, and the new controls have room at phone size and in fullscreen. Budgets are not raised.
9. The check on a real GPU that #3556 asks for is there, or the PR and the issue say that it is outstanding.
10. Compare, fullscreen, phone, following a ray and the bounding boxes work with both kinds of light.
