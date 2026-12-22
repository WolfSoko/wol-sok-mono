# Plan #3502 step 4: division, movement, and the root under 400 lines

Spec: the "Step 4" section of `docs/specs/3502-…-movement.md`. The paths are
under `libs/features/bacteria-engine/src/lib/state/simulation/`. Before each
commit: run the engine's Jest (`cpu/`, then all of it in the background),
type-aware oxlint on the engine, `npx tsc -p libs/features/bacteria-engine/tsconfig.spec.json --noEmit` and oxfmt.

1. **`cpu/colony.ts` and `cpu/colony-rules.ts` + specs.** Move the shapes
   and the free-standing rules. The root re-exports them, the `cpu/` modules
   import them from `colony.ts`, and the existing specs of `colonyIntent`,
   `paceSteps` and `maxSteps` move with them. Commit
   `refactor(feat-shared-bacteria-engine): move the CPU colony shapes and
   rules into cpu/`.
2. **`cpu/free-cells.ts` and `cpu/division.ts` + specs.** Write the specs
   first with a pinned or recording `random`, then move the code. The root's
   `divide()` becomes a one-liner. Commit `refactor(...): move the CPU
   division into cpu/division`.
3. **`cpu/movement.ts` + spec.** Write the spec first: rays, slides, ice,
   cryo, the hunt clamp, and a draw-order case for division plus movement.
   Then move `move`, `tryMove` and `occupy`. The root's `move()` becomes a
   one-liner. Commit `refactor(...): move the CPU movement into
   cpu/movement`.
4. **Verify.** Run the full engine Jest and the CPU bench (all phases). Run
   `node --expose-gc tools/perf/engine-bench.mjs --report-only` three times each on `main` and on the
   branch, alternating. Check `wc -l` against the limits.
5. **PR** "Part of #3502" (the last step). Then a review by a fresh subagent
   and a short review of the fix commits. Merge the current main in before
   the merge request, and quote CI's `perf` lines of the head.
