# Plan #3502 step 2: occupancy, hunt field, nutrients and feed

Spec: the "Step 2" section of `docs/specs/3502-…-movement.md`. The paths are
under `libs/features/bacteria-engine/src/lib/state/simulation/`. Before each
commit: run the engine's Jest (`cpu/`, then all of it in the background),
type-aware oxlint on the folder, `npx tsc -p libs/features/bacteria-engine/tsconfig.spec.json --noEmit` and oxfmt.

1. **`cpu/occupancy.ts` + spec.** Write the spec first: a hand-made 8x8 grid
   with a cell size of 4 and two colonies. Then move `buildGrid`,
   `buildHuntField` and `crowdedCells` over with the same loops, reading the
   arrays into locals once per call. The root's `buildGrid()` becomes a
   one-liner. Commit `refactor(feat-shared-bacteria-engine): move the CPU
   occupancy and hunt field into cpu/occupancy`.
2. **`cpu/nutrients.ts` + spec.** Write the spec first: one pellet, a red and
   a blue bacterium inside its box and one outside; a kill's feed. Then move
   `updateNutrients`, `clearNutrientBonus`, `leaveFood` and the feed reset of
   `applyCaptures` (`clearFeed`). The root's `updateNutrients()` becomes a
   one-liner. Commit `refactor(feat-shared-bacteria-engine): move the CPU
   nutrients and feed into cpu/nutrients`.
3. **Verify.** Run the full engine Jest (the golden replay included), the CPU
   bench (all phases reported), and `node --expose-gc tools/perf/engine-bench.mjs --report-only` on
   `main` and on the branch, then `wc -l`.
4. **PR** "Part of #3502" with the perf table and the acceptance list.
