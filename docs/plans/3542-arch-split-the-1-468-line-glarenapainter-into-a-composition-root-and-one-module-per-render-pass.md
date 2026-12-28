# Plan for #3542: `GlArenaPainter` as a composition root

Spec: `docs/specs/3542-…-one-module-per-render-pass.md`. All paths are below
`libs/features/bacteria-rendering/src/lib/arena/gl/`. Every task keeps
`npx nx test feat-bacteria-rendering` green and is one commit
`refactor(feat-bacteria-rendering): …`.

Before task 1: record the call trace and the shader sources of `main` with the
throwaway harness (kept outside the repo). It runs again after every task.

## Step 1: shapes, floor, walls, copy (PR 1, with spec and plan)

1. **Geometry** — `colony-box.ts` (`arenaBox(bounds, margin, size)`,
   `passBox(…, view)`, `inView(…, view)`), used by the painter.
   Spec `colony-box.spec.ts` first: grown and clamped to the arena, cut to the
   view plus margin, never negative, in and out of view.
2. **Kit and chunks** — `pass-kit.ts` (`Viewport`, `useFullscreen`, `useBox`,
   `setView`, `useAlphaBlend`), `passes/glsl-chunks.ts`; `shaders.ts` imports
   the chunks. Spec `pass-kit.spec.ts`: the box in clip space, the view's
   uniform, the blend function.
3. **Shape pass** — `passes/shape-pass.ts` (`draw(batch, view)`,
   `drawMarks(layer, view)`, `drawLight(layer, view)`). Spec: an empty batch draws nothing, one
   instanced call per batch, light blending set and put back.
4. **Walls pass** — `passes/walls-pass.ts` (`lay(walls, theme)`,
   `draw(view)`), which removes the `this.view` swap. Spec: laid once per walls
   and theme, again on a new theme, nothing for a level without walls, the
   whole arena flipped while laying.
5. **Floor pass** — `passes/floor-pass.ts` (`setTheme`, `setZones`,
   `draw({ view, previous, alpha })`). Spec: the last frame on unit 2 and
   unbound after, the zones' sampler on unit 0 without zones, the old zones'
   texture deleted.
6. **Blit pass** — `passes/blit-pass.ts` with the packed ambience
   (`shown-ambience.ts`) as an argument. Spec: depth off without ambience, wisps packed only while it
   moves.
7. **Verify and PR 1** — trace, shader sources, pixels, affected lint,
   typecheck, tests and build; review; merge; watch the deploy.

## Step 2: colonies, glow, targets, capture (PR 2)

1. **Colony cells pass** — `passes/colony-cells-pass.ts` (`encodeCells`,
   `passMargins`, cells and blur programs, the targets per colony), with the
   tests of both functions moved to its spec.
2. **Colony pass** — `passes/colony-pass.ts` (`packTints`) and
   `passes/colony-shader.ts`; tests of `packTints` move.
3. **Glow pass** — `passes/glow-pass.ts`. Spec: no draw without a GPU colony,
   the box around all colonies, blending put back.
4. **Frame targets** — `frame-targets.ts`. Spec: swap, resize keeps the last
   frame, a fresh trail.
5. **Capture** — `layer-capture.ts` with `keepBox` and its test.
6. **Clean up** — delete `shaders.ts`; the painter is under 400 lines; the
   path in `libs/features/lazy/bacteria-game/CLAUDE.md` and the lib's README.
7. **Verify and PR 2** as in step 1; the issue is done.
