# Plan #3502 step 1: CpuGrid, read model, walls

Spec: `docs/specs/3502-…-movement.md` (same slug). All paths below are under
`libs/features/bacteria-engine/src/lib/state/simulation/`. Checks before each
commit: `npx nx test feat-shared-bacteria-engine`, `npx nx lint
feat-shared-bacteria-engine`, `npx nx format:write`.

1. **`cpu/neighbours.ts`** — move `NEIGHBOURS`, `NEIGHBOUR_X`, `NEIGHBOUR_Y`
   out of the class file; the class imports them.
   Test: existing specs. Commit with task 2.
2. **`cpu/cpu-grid.ts` + spec** — `CpuGrid` with every typed array and
   counter of the class, `resize(width, height, cellSize)` (the arena-sized
   arrays, the coarse sizes, `coarseColumn`, `coarseRow`, `neighbourOffsets`),
   `prepareColonyFields(colonyCount)` (`influence`, `huntFieldX/Y`, `enemiesNear`, only on a
   change of the count, else `influence` cleared), `isOpen(x, y)`. The spec
   writes first: sizes after `resize`, walls stay `EMPTY_CELL` filled,
   coarse index of a corner cell, neighbour offsets, `prepareColonyFields` reallocates
   only on a new count. Then the class swaps its fields for `this.grid` and
   destructures arrays into locals in each method (no per-cell property
   chain). Commit `refactor(feat-shared-bacteria-engine): keep the CPU
   simulation's arrays in one CpuGrid`.
3. **`cpu/removals.ts` + spec** — `Removal`, `Death`, `Capture`,
   `compact(colonies, ...lists)`. Spec first: removes marked bacteria from
   several colonies, keeps order, leaves colonies without marks alone.
   Commit `refactor(...): move removals out of the CPU simulation`.
4. **`cpu/simulation-view.ts` + spec** — `summarize(grid, colonies)`,
   `countBlocks(grid, colonies, cellSize, tick)`, `nearestEnemy(colonies,
   playerId, from)`, `colonyLayers(colonies, boosts)`. Spec first: centre and
   hill count on a hand-made grid, block counts, nearest enemy skips own
   colony and returns null without enemies. The class keeps its caches
   (`colonySummaries`, `colonyBlocks`) and delegates. Commit
   `refactor(...): move the CPU simulation's read model into simulation-view`.
5. **`cpu/walls.ts` + spec** — `stampWalls(grid, arena, elapsedSec)`,
   `stampDynamicWalls(grid, arena)`, `advanceDynamicWalls(grid, colonies,
   arena, elapsedSec)`, `evictFromWalls`, `findEscape(grid, x, y, reach)`.
   Spec first: `findEscape` returns the nearest ring's free cell and -1 when
   packed; eviction moves a trapped bacterium to a free cell, crushes and
   counts (`lost`, `events.crushed`) when none is left; nothing changes when
   no bacterium is trapped. Commit `refactor(...): move the CPU simulation's
   walls into their own module`.
6. **Verify** — `npx nx test feat-shared-bacteria-engine` (golden replay
   included), `npx nx run feat-shared-bacteria-engine:perf` on `main` and on
   the branch on the same machine, `npx nx affected -t lint,lint-templates,
   typecheck-specs,test` (background), line counts with `wc -l`.
7. **PR** "Part of #3502" with spec, plan, code and the perf table.
