# #3542 Split `GlArenaPainter` into a composition root and one module per render pass

## Goal

`libs/features/bacteria-rendering/src/lib/arena/gl/gl-arena-painter.ts` (1,468
lines) becomes a composition root of under 400 lines: the context, the order of
the frame, the trail's two targets, the `checkGl` labels and the `ArenaPainter`
API. Each render pass is a module under `arena/gl/passes/` that owns its
program, its uniform names, its shader and its textures or targets.
`shaders.ts` (1,326 lines) is split along the same passes and goes away.

## Non-goals

- No visible change and no change of GL behaviour: in a frame, the same GL
  calls run in the same order with the same arguments.
- No change to the public API of the lib (`GlArenaPainter`, `ArenaPainter`).
- No change to `ShapeBatch`, the weapons', fronts' and ambience's logic, the
  Canvas 2D painter or the GPU simulation's passes (`gl/`).
- No new optimisation of the passes.

## Design

```
arena/gl/
  gl-arena-painter.ts      context, frame order, trail swap, checkGl, API
  frame-targets.ts         FrameTargets: trail and next, swap, resize, clear
  layer-capture.ts         the diagnostic's layers (keepBox, glowOf)
  colony-box.ts            arenaBox, passBox, inView (pure)
  canvas-box.ts            as today
  shown-ambience.ts        the ambience the last frame showed; outlasts the context
  pass-kit.ts              drawFullscreen/drawBox set-up, setView, alphaBlend
  passes/
    glsl-chunks.ts         ARENA_POSITION, HASH, NOISE, HEX
    floor-pass.ts          floor and zones textures; reads the last frame
    walls-pass.ts          the walls' layer: lay once, draw per frame
    shape-pass.ts          instanced shapes and mark layers
    colony-cells-pass.ts   a colony's cells and blurred density, before the frame
    colony-pass.ts         a colony over the frame
    colony-shader.ts       COLONY_FRAGMENT (about 700 lines of GLSL)
    glow-pass.ts           the glow of the fights
    blit-pass.ts           copy to the canvas with depth, mist and bubbles
```

A pass is a class built from the context and the sizes that never change
(`new FloorPass(gl, size)`). The painter builds all of them in `setup()`, and
again on `webglcontextrestored`.

## Decisions

1. **The view is an argument of every `draw`.** A pass that needs
   the target's pixels too takes a `Viewport` (`{ view, width, height }`), the
   others the bare `view`, so no pass reads it from the instance. `layWalls` passes
   its flipped whole-arena view instead of swapping `this.view`. The painter
   keeps the last frame's view only to hand it to `showLastFrame`.
2. **A pass holds only what the GPU context owns, plus scratch arrays.** What
   must outlive a lost context (theme, zones, the shown ambience, weapons,
   fronts) stays with the painter, which hands it to the new passes. The
   walls' "laid for" memo lives in the pass, so a restored context lays them
   again without a reset by hand.
3. **Classes, not closures or a pass interface.** The passes' `draw` arguments
   differ, so a common interface would only hide them; the painter names each
   call.
4. **The colony is two passes.** Preparing the cells and density runs before
   the frame's target is bound (a tiling GPU stores and loads a target at each
   switch) and drawing runs in it. Two modules make that order visible.
5. **Shaders sit in the pass's file,** with one exception: the colony's shader
   is about 700 lines and gets `colony-shader.ts` beside its pass. Chunks used
   by several shaders are in `glsl-chunks.ts`. The GLSL text stays byte for
   byte the same.
6. **The workarounds move with their passes, with their comments:** #3231 (the
   last frame on a unit of its own, unbound at once) in `floor-pass.ts` and
   `frame-targets.ts`, #3174 (a box quad, never a scissor, on the frame's
   target) in `pass-kit.ts`.
7. **Equality is proven by a trace, not by reading.** A throwaway script plays
   the same scenarios on the old and the new painter over the recording fake
   context and compares the ordered calls with arguments; a second one compares
   the pixels of both in Chromium. Neither is committed: a golden trace would
   fail on every intended change. The permanent guard is the existing painter
   spec plus a spec per pass.

## Steps (one PR each, "Part of #3542")

1. `glsl-chunks`, `pass-kit`, `colony-box`, and the shape, floor, walls and
   blit passes. The painter keeps the colonies, the glow and the capture.
2. The colony cells, colony and glow passes, `frame-targets`, `layer-capture`;
   `shaders.ts` is deleted and the painter ends under 400 lines.

Two PRs rather than one per pass: each release needs a check on a real device,
and the trace covers every pass at once.

## Acceptance (whole issue)

- A1. `gl-arena-painter.ts` has under 400 lines and holds no uniform names.
- A2. Each pass is a file under `arena/gl/passes/` with its shader and uniform
  names; `shaders.ts` is gone.
- A3. No pass reads the view from shared mutable state.
- A4. `gl-arena-painter.spec.ts` stays green with its painter-level tests
  unchanged (trail, no scissor on the frame's target, restored context,
  diagnostics); tests of moved pure functions move with them.
- A5. The GL call trace of a frame is the same before and after, for: CPU and
  GPU colonies, every look, zones, static and moving walls, weapons and tints,
  ambience with and without reduced motion, a zoomed view, a new render scale
  and a restored context.
- A6. The compiled shader sources are the same strings before and after.
- A7. Each PR notes a check on a real device.

A1 and A2 hold after step 2; A3 to A7 hold for each step.

## Real device (A7), decided

The session can compare pixels in Chromium only, on SwiftShader where the runner
has no GPU, which is no phone. Decided with the draft (2026-12-28): both PRs
merge on the trace and the pixel comparison, each says plainly that no phone was
checked, and one check on a Mali phone is filed as a manual step for the owner
after the second PR.
