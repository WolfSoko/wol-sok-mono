# #3502 Split the CPU `BacteriaSimulation` into a composition root and one module per rule

## Goal

`libs/features/bacteria-engine/src/lib/state/simulation/bacteria-simulation.ts`
(1,720 lines, one class with about 30 typed-array fields and 45 methods) becomes
a composition root of under ~400 lines that owns one state object, `CpuGrid`,
and calls one module per rule in the existing step order. Every module lives in
`state/simulation/cpu/`, stays under ~300 lines and has a spec of its own. A
rule change is then local, testable on its own and reviewable, and the CPU
simulation takes the shape of the GPU mirror's passes (`grid/cell-passes.ts`).

## Non-goals

- No rule change: the match plays bit for bit as before. `golden-replay.spec.ts`
  (`cpu`) stays green unchanged, without a `BALANCE_VERSION` bump.
- No public API change: `src/index.ts`, `/balance` and every name
  `bacteria-simulation.ts` exports today (`EMPTY_CELL`, `WALL_CELL`, `Colony`,
  `ColonySpawn`, `StepEvents`, `attackOf`, `colonyIntent`, `paceSteps`, …)
  keep their import path. `variant` stays `'cpu'`.
- No shared code with the GPU simulation's passes beyond what is shared today.
- No perf baseline raise.

## Steps (one PR each, "Part of #3502")

1. **State, read model, walls** (this PR):
   - `cpu/cpu-grid.ts`: `CpuGrid`, every typed array of the class with its
     sizes and scratch counters, allocated by `resize(width, height,
     cellSize)` and `prepareColonyFields(colonyCount)` (the per-colony coarse fields), plus
     `isOpen(x, y)`. No rule logic.
   - `cpu/neighbours.ts`: `NEIGHBOURS`, `NEIGHBOUR_X`, `NEIGHBOUR_Y`.
   - `cpu/removals.ts`: `Removal`, `Death`, `Capture` and `compact` (removes
     marked bacteria from their colonies), shared by walls and combat.
   - `cpu/simulation-view.ts`: `summarize`, `countBlocks`, `nearestEnemy`,
     `colonyLayers` as plain functions of the grid and the colonies.
   - `cpu/walls.ts`: `stampWalls`, `stampDynamicWalls`, `advanceDynamicWalls`,
     `evictFromWalls`, `findEscape`.
2. **Grid, hunt field, nutrients and feed**: `cpu/occupancy.ts` (`buildGrid`,
   `buildHuntField`, `crowdedCells`) and `cpu/nutrients.ts`
   (`updateNutrients`, `clearNutrientBonus`, `leaveFood`).
3. **Weapons and combat**: `cpu/weapon-strikes.ts` (`WeaponHits`, `HIT_LISTS`,
   `weaponHits`, `strikePhages`, `effectDivideFactor`) and `cpu/combat.ts`
   (`runCombat`, `strongestEnemy`, `applyCaptures`, `clearDeaths`).
4. **Division and movement**: `cpu/division.ts`, `cpu/movement.ts`; the
   free-standing helpers at the top of the file (`attackOf`, `colonyIntent`,
   `paceSteps`, …) move to `cpu/colony-rules.ts`, re-exported from
   `bacteria-simulation.ts`. The root ends under ~400 lines.

Each step's spec and plan are agreed before it is built.

## Decisions

1. **One mutable state object, `CpuGrid`, passed explicitly.** All rules read
   and write the same arrays (`owner` is the occupancy every rule asks), so
   splitting the state per module would only move the coupling into getters.
   One plain class without logic makes the shared state visible in every
   signature instead of hiding it behind `this`. Reason over closures or a
   pass class per rule: plain functions are the cheapest to call and to test.
2. **Modules are plain functions taking `(grid, colonies, …)`**, with
   `GameBalance`, `random` and the `ArenaFixtures` as parameters where needed.
   No per-cell getter, closure or allocation: each function reads the arrays
   it needs into locals once per call, as the methods do today (the issue's
   perf risk).
3. **The composition root keeps the order.** `BacteriaSimulation.step()` calls
   the same phases in the same order and draws `random` in the same order, so
   the random stream and therefore every replay checksum stays the same.
4. **Specs per module test the rule directly** on a small `CpuGrid` (eviction
   from a moving wall, crushing when packed, the escape search radius, block
   counts, the hill count), next to the `step()`-level spec, which stays as it
   is.
5. **Reallocation stays where it was triggered.** `resize` reallocates the
   arena-sized arrays, `buildGrid` the per-colony fields on a colony count
   change: both call `CpuGrid`'s methods from step 1 on (`buildGrid` itself
   moves to `cpu/occupancy.ts` in step 2).
6. **Each phase the bench times stays a private method of the root.** The
   CPU bench (`libs/features/lazy/bacteria-game/perf/cpu-simulation.bench.ts`)
   wraps `buildGrid`, `updateNutrients`, `runCombat`, `applyCaptures`,
   `compact`, `divide` and `move` by name. Every step keeps those names as
   one-line private methods that call the module's function, so the bench
   still reports per phase. It throws on a missing phase, so a step that
   breaks this shows up as soon as the bench is run.

## Acceptance (whole issue)

- `bacteria-simulation.ts` is a composition root under ~400 lines; no module
  in `cpu/` above ~300 lines.
- Each concern of the issue's table lives in its own file under
  `state/simulation/cpu/` with a spec of its own.
- `golden-replay.spec.ts` unchanged and green; `feat-shared-bacteria-engine:perf`
  within its baseline (no `perf(...)` baseline raise).
- The engine's public API (`src/index.ts`, `/balance`) unchanged.

## Acceptance (step 1)

- `cpu/cpu-grid.ts`, `cpu/neighbours.ts`, `cpu/removals.ts`,
  `cpu/simulation-view.ts` and `cpu/walls.ts` exist, each under ~300 lines,
  each with a spec (`neighbours.ts` is constants only and needs none).
- `BacteriaSimulation` holds no typed array of its own: every one lives in its
  `CpuGrid`.
- `bacteria-simulation.spec.ts`, `golden-replay.spec.ts` and the rest of the
  engine's specs pass unchanged; lint, `typecheck-specs` and the build of the
  dependents pass.
- `feat-shared-bacteria-engine:perf` reports every replay within +10% of its
  baseline locally against `main` measured on the same machine (CI's numbers
  are report-only).
- The public exports of `bacteria-simulation.ts` and `src/index.ts` are
  unchanged.

## Open questions

- None for step 1. Whether `CpuGrid` should later be shared with the replay
  viewer's read side is out of scope.

## Step 2: occupancy, hunt field, nutrients and feed

Step 1 shipped in #3504 (`cpu-grid.ts`, `neighbours.ts`, `removals.ts`,
`simulation-view.ts`, `walls.ts`).

- `cpu/occupancy.ts`: `buildGrid(grid, colonies)` (occupancy, energy
  snapshot, coarse density, then the hunt field), `buildHuntField(grid,
  colonyCount)` and `crowdedCells(grid)`. Plain functions of the grid, which
  clamp the bacteria into the arena as before.
- `cpu/nutrients.ts`: `updateNutrients(grid, colonies, arena, balance,
  deltaTimeSec)` with `clearNutrientBonus(grid, pelletCount)`, and the feed
  of kills: `leaveFood(grid, x, y, winner, feedEnergyPerCapture)` and
  `clearFeed(grid)`. `clearFeed` is today's first block of `applyCaptures`,
  which still calls it first, so the order is unchanged.
- The root keeps `buildGrid` and `updateNutrients` as one-line private phases
  (Decision 6) and calls the module functions for the hunt field and the
  feed. `leaveFood` is called by `strikePhages` and `applyCaptures`, which
  stay in the root until step 3.
- No random draw in these passes; the order of the calls in `step()` is
  unchanged.
- Comparing CPU bench numbers across steps: since #3504 the bench's
  `compact` phase no longer counts the removals of a wall's eviction
  (`walls.ts` calls the module's `compact` itself), so it reads a little
  lower than before #3504 on maps with gates.

### Acceptance (step 2)

- `cpu/occupancy.ts` and `cpu/nutrients.ts` exist, each under ~300 lines,
  each with a spec of its own: the occupancy and energy snapshot with a
  clamped bacterium, the coarse density per colony and in total, the
  crowded cells (a cell and its eight around), the hunt direction pointing
  at the enemies and `enemiesNear` only where an enemy is in or around the
  coarse cell; the bonus inside a pellet's box and its clearing next tick,
  the eaters counted per colony and a pellet eaten up credited, the feed of
  a kill on its cell and on the winner's neighbours only, cleared by
  `clearFeed`.
- The engine's specs pass unchanged, the golden replay included, with no
  `BALANCE_VERSION` bump. The CPU bench
  (`libs/features/lazy/bacteria-game/perf/cpu-simulation.bench.ts`) still
  reports all seven phases.
- The `perf` bench ratios are within +10% of `main` on the same machine,
  with no baseline change.
- The public exports are unchanged.

## Step 3: weapon strikes and combat

Step 2 shipped in #3506 (`occupancy.ts`, `nutrients.ts`).

- `cpu/weapon-strikes.ts`: `WeaponHits` (exported for the combat, division
  and movement passes) and the module-private `HIT_LISTS`, `weaponHits(colonies, effects,
  hits)` (sorts the step's effects into the lists kept from step to step,
  allocating nothing in a plain match), `strikePhages(grid, colonies, hits,
  arena, random, feedEnergyPerCapture)` and `effectDivideFactor`.
- `cpu/combat.ts`: `runCombat(grid, colonies, hits, attackFactor, deaths,
  balance, deltaTimeSec)` (the pressure, drain, regeneration and overcharge
  per bacterium; returns the captures and collects the deaths),
  `strongestEnemy`, `applyCaptures(grid, colonies, captures, arena, balance,
  random)` and `clearDeaths(grid, deaths)`.
- The root keeps `runCombat` and `applyCaptures` as one-line private phases
  (Decision 6), `weaponHits`, `strikePhages` and `clearDeaths` as calls in
  `step()`. `effectDivideFactor` and the hit lists are read by `divide` and
  `move` until step 4.
- Random draws: `strikePhages` draws once per covered bacterium and
  `applyCaptures` once per capture, in the same order as before.
- The combat loop is the hottest of the step (about 45% of a tick in the CPU
  bench): it keeps reading every array into locals once per call, takes the
  colonies' columns once per colony, and adds no call, closure or allocation
  per bacterium.

### Acceptance (step 3)

- `cpu/weapon-strikes.ts` and `cpu/combat.ts` exist, each under ~300 lines,
  each with a spec of its own: hit lists per weapon, owner excluded, the
  shield only through the toughness, and lists reused; a phage turning a
  bacterium (pinned random) with its energy, captured/lost/events and food,
  and leaving it alone when the draw misses; the drain of a bacterium under
  pressure, regeneration without pressure, the overcharge decay, toxin and
  antibiotic deaths with no captor, a capture by the strongest enemy and a
  tie on fumes; the capture converting or digesting by the draw, the feed
  cleared first; deaths freeing their cells.
- The engine's specs pass unchanged, the golden replay included, with no
  `BALANCE_VERSION` bump; the CPU bench reports all seven phases.
- Perf: at least three same-machine runs of `engine-bench.mjs` of `main`
  against the branch per fixture show no slowdown beyond the noise, and the
  PR's CI `perf` lines (now against the Node 26 baseline from #3510) are
  quoted with their verdicts.
- The public exports are unchanged.

## Step 4: division, movement, and the root under 400 lines

Step 3 shipped in #3515 (`weapon-strikes.ts`, `combat.ts`); the root has 857
lines.

- `cpu/free-cells.ts`: `freeNeighbour(grid, x, y, start)` and
  `hasFreeNeighbour(grid, x, y)`, which division and movement both ask.
- `cpu/division.ts`: `divide(grid, colonies, order, hits, balance, random,
  deltaTimeSec)` and `findFreeNeighbour(grid, x, y, random)`. `order` is the
  shuffled colonies the root draws, as today.
- `cpu/movement.ts`: `move(grid, colonies, order, targets, hits, paces,
  balance, random, deltaTimeSec)`, `tryMove` and `occupy`. The per-colony
  pace stays the root's (`paces`), passed in.
- `cpu/colony-rules.ts`: the free-standing rules at the top of the root
  (`attackOf`, `divideChanceOf`, `ColonyIntent`, `colonyIntent`,
  `paceSteps`, `maxSteps`), re-exported from `bacteria-simulation.ts`.
- `cpu/colony.ts`: the shapes the modules share (`Nutrient`, `Colony`,
  `ColonySpawn`, `StepEvents`, `noEvents`, `addEvents`), re-exported from
  `bacteria-simulation.ts`. The `cpu/` modules then import them from there,
  and the type-only import cycle with the root goes away.
- The root keeps `divide` and `move` as one-line private phases
  (Decision 6), and `shuffled()`: the two shuffles still draw before
  division and before movement, in that order.
- Hot loops: `move` asks `hasFreeNeighbour` and may call `tryMove` and
  `occupy` per bacterium; they become plain functions that take the grid, the
  same calls as the methods were, with no closure or allocation.

### Acceptance (step 4, and the issue's)

- `bacteria-simulation.ts` is under ~400 lines; no module in `cpu/` above
  ~300 lines; every module with its own spec (`colony.ts`, types and two
  small helpers, takes the spec of `addEvents`/`noEvents`).
- Specs: a free neighbour from the given start and none when packed, the
  edge of the arena; division into a free cell with the energy split, none
  below the threshold or at the capacity, agar doubling, the bloom and the
  freeze; movement along the ray stopping at a wall (no tunnelling), the
  slide when blocked, the random step, ice and cryo holding back, the hunt
  bending the course but never back against the crosshair, a bacterium with
  no free cell drawing nothing; `colonyIntent`, `paceSteps` and `maxSteps`
  as today. One spec fails when the order of the random draws in a step's
  division and movement changes.
- The engine's specs pass unchanged, the golden replay included, with no
  `BALANCE_VERSION` bump; the CPU bench reports all seven phases.
- Perf: at least three same-machine runs per side, no slowdown beyond the
  noise, the PR head's CI `perf` lines quoted with their verdicts, and the
  branch on the current main before the merge request.
- The public exports of `bacteria-simulation.ts` and `src/index.ts` are
  unchanged.
