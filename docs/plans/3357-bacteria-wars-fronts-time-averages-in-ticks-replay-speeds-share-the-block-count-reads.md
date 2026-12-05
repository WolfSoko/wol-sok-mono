# Plan 3357 — fronts on ticks, shared block-count reads

Spec: [docs/specs/3357-bacteria-wars-fronts-time-averages-in-ticks-replay-speeds-share-the-block-count-reads.md](../specs/3357-bacteria-wars-fronts-time-averages-in-ticks-replay-speeds-share-the-block-count-reads.md)

1. **Block counts carry their tick** (engine)
   - Files: `state/simulation/simulation.ts` (`BlockCounts.tick`), `bacteria-simulation.ts` (step counter), `grid/grid-war.ts` (`reportStep`), fakes and specs building `BlockCounts` (`bot-senses.spec.ts`, rendering `arena/testing/fronts.ts`, minimap specs).
   - Tests first: `bacteria-simulation.spec.ts` (tick after n steps, 0 after `init`), `grid-war.spec.ts` (tick of the report in hand).
   - Commit: `feat(feat-shared-bacteria-engine): stamp block counts with their tick (#3357)`.
2. **Fronts average on ticks and start over on a jump** (rendering)
   - Files: `arena/fronts.ts`, `arena/front-fx.ts`, `arena/arena-painter.ts`, `arena/arena-content.ts`, both painters where they pass `warJumped`, game lib `replays/replay-scene.ts`.
   - Tests first: `fronts.spec.ts` (1x/2x/4x cadences agree; jump forward and back clear; same tick is no news), `front-fx.spec.ts` (no `warJumped`), `arena-content.spec.ts`, `replay-viewer.component.spec.ts`.
   - Commit: `fix(feat-bacteria-rendering): time the fronts' averages in ticks (#3357)`.
3. **One paced block reader for the minimap and the fronts**
   - Files: new `arena/paced-block-source.ts` (+ spec, export from the lib's index), `arena/front-fx.ts` (drop `READ_SEC`), `arena/arena-content.ts` (takes the paced source), game lib `stage/stage-frame.ts`, `replays/replay-scene.ts`.
   - Tests first: `paced-block-source.spec.ts`, `stage-frame.spec.ts` (one count per cadence for minimap and fronts).
   - Commit: `perf(feat-bacteria-rendering): share one paced block-count read (#3357)`.
4. **Marks lose their weapon names**
   - Files: new `arena/marks.ts`, `weapon-fx.ts`, `front-fx.ts`, `arena-renderer.ts`, `canvas-arena-painter.ts`, `gl/gl-arena-painter.ts`, `gl/shape-batch.ts`, `gl/shaders.ts`, their specs.
   - Tests: the existing specs, unchanged in what they expect.
   - Commit: `refactor(feat-bacteria-rendering): move the mark pipeline to marks.ts (#3357)`.
5. **Checks**: `nx affected -t lint,lint-templates,test,typecheck-specs,build`, format, golden replay specs; PR with spec, plan and code.
