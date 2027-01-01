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

## Acceptance

1. Full light shows diffuse, specular, glossy, mirrored and transparent surfaces, soft shadows and three lamps.
2. The picture gets cleaner at rest, stops at its limit, and starts again when something changes.
3. Bounces, sun and lamps can be set; with 0 bounces no mirrored or bent light is left.
4. "All steps" and the table show the cost of all rays, and it grows with the bounces.
5. GPU and CPU agree on average. Simple light looks as before, except for the balls with new materials.
6. No GPU submission gets longer than in step 3 by more than the bounces explain; measured and named in the PR.
7. Compare, fullscreen, phone, following a ray and the bounding boxes work with both kinds of light.
