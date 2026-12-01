# Plan: Bacteria Wars, show at the fight fronts which player has the upper hand (#3349)

Spec: `docs/specs/3349-bacteria-wars-show-at-fight-fronts-which-player-has-the-upper-hand.md`.
One PR, branch `3349-fight-fronts-show-who-wins`, test first per task. All code in `feat-bacteria-rendering`
(`libs/features/bacteria-rendering/src/lib/arena/`).

## 1. `FrontTracker`: who wins where, from block counts

- Files: `arena/fronts.ts` (+ `fronts.spec.ts`).
- `update(blocks, deltaSec)`, `forEach(visit)`, `reset()`; the thresholds and times as named constants.
- Specs (hand-built `BlockCounts`): no front where one colony is alone or two stand still; a colony gaining in a block
  shows as its winner, its strength growing with the lead; the angle points from the winner's bacteria to the loser's;
  a turned fight fades and comes back with the other winner; strays under `MIN_PRESENT` and blocks where the colonies
  do not meet show nothing; the same counts read twice change nothing; another arena size starts over.
- Commit: `feat(feat-bacteria-rendering): FrontTracker reads who gains ground at each front (#3349)`

## 2. `FrontFx`: the glow and the chevrons

- Files: `arena/front-fx.ts` (+ `front-fx.spec.ts`).
- `update(frame)` fills `marks`: a `glow` per front in view, a chevron (two rim and two body `ellipse` arms) per
  spaced front; capped by `particleBudget`.
- Specs: the winner's colour on glow and arms, the arms meeting ahead of the block along the front's angle, a dark
  rim under each arm, size and alpha growing with the strength, no sway with reduced motion, fronts outside the view
  left out, the cap and the spacing kept, nothing without block counts.
- Commit: `feat(feat-bacteria-rendering): FrontFx draws the winner's glow and chevrons at each front (#3349)`

## 3. Into the frame and both painters

- Files: `arena/arena-painter.ts` (`ArenaFrame.blockCounts?`), `arena/arena-content.ts`, `arena/canvas-arena-painter.ts`,
  `arena/gl/gl-arena-painter.ts`, with their specs (`arena-content.spec.ts`, `gl-arena-painter.spec.ts`, a canvas
  painter spec where one exists).
- `arenaContent` passes `simulation.blockCounts()`; each painter updates its `FrontFx` and draws `marks` after the
  colonies and the fight glow, before the weapons' `over` layer.
- Specs: `arenaContent` carries the simulation's block counts; the GL painter draws the fronts' marks in its shape
  batch; the canvas painter draws them.
- Commit: `feat(feat-bacteria-rendering): paint the fronts on both arena painters (#3349)`

## 4. Three looks and the setting (decided on requests 2196 and 2200)

- Files: `arena/front-fx.ts` (`FrontLook`, `FRONT_LOOKS`, `frontLook` in the frame), `arena/weapon-fx.ts` (mark kind
  `chevron`, `CHEVRON_SPREAD`), `arena/gl/shape-batch.ts` and `arena/gl/shaders.ts` (shape kind 10),
  `arena/arena-renderer.ts` (Canvas 2D chevron), `arena/arena-painter.ts` (`ArenaFrame.frontLook`), the lib's index;
  in the game lib `settings/setting-table.ts` (`frontLook`), `menu/settings.component.*`, the `settings` texts in
  English and German, `stage/stage-frame.ts`, `replays/replay-scene.ts`, `replays/replay-viewer.component.ts`,
  `replays/my-matches.component.*`, `replays/replay-screen.component.ts`, with their specs.
- Specs: each look's marks; the chevron's instance and its Canvas 2D stroke; the settings screen offers the looks
  (default and stored, in German too); the stored sample in `device-settings.spec.ts`; the stage and the replay scene
  hand the look to the painter.
- Commit: `feat(feat-lazy-bacteria-game): pick how the fronts show who is winning in Settings (#3349)`

## 5. The surging fight (decided on request 2204, the user's message 366)

- Files: `arena/front-fx.ts` (`surge` look, the default; size and opacity by strength), `arena/weapon-fx.ts` (mark kind
  `surge`), `arena/gl/shape-batch.ts` and `arena/gl/shaders.ts` (shape kind 11), `arena/arena-renderer.ts` (Canvas 2D
  crests), the `settings` texts in English and German, with their specs.
- Specs: the surge's colour, way, place and clock; bigger and brighter for a clearer front; frozen with reduced
  motion; one per spaced front; its instance and its Canvas 2D crests; the settings screen and the stage default to it.
- Commit: `feat(feat-bacteria-rendering): a surging fight at the fronts, the default look (#3349)`

## 6. Check and document

- Production build of `bacteria-game-remote` before and after: `allScript` and the chunk holding the rendering lib,
  named in the PR. The perf e2e frame interval before and after on the same machine.
- Screenshots of a match on the Canvas 2D and the WebGL painter for the PR.
- Game lib `CLAUDE.md`: one paragraph on the fronts beside the fight glow (where the effect lives, that it reads only
  block counts).
- Commit: `docs(feat-lazy-bacteria-game): the fight fronts in the game's CLAUDE.md (#3349)`
