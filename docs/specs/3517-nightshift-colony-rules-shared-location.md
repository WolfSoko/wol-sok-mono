# #3517 Move the colony rules out of `cpu/` to a location both simulations share

## Goal

`colony-rules.ts` holds the rules a colony plays by on the CPU and the GPU
simulation alike (`attackOf`, `divideChanceOf`, `colonyIntent`, `paceSteps`,
`maxSteps`), yet lives under `state/simulation/cpu/`, and `grid/grid-war.ts`
takes it through the re-exports of the CPU simulation's root. The file's place
and its imports should show that the rules are shared.

## Non-goals

- No behaviour change, so no `BALANCE_VERSION` bump and no new golden.
- No change to what `bacteria-simulation.ts` exports: #3502 fixed those names,
  and `bacteria-simulation.spec.ts` takes `colonyIntent`, `maxSteps` and
  `paceSteps` from there. The lib's entries never exported the rules.
- `cpu/colony.ts` (`ColonySpawn`, `Nutrient`, `StepEvents`) stays where it is;
  `grid-war.ts` keeps taking those types from `bacteria-simulation.ts`.
- The spec of #3502 keeps the old path: it records what that issue did.

## Decisions

1. **`state/simulation/colony-rules.ts`, no new folder.** The simulation root
   already holds what both simulations share (`game-balance.ts`,
   `evolution.ts`, `weapon-effects.ts`); a `shared/` folder for one file would
   split that group.
2. **`cpu/`, `grid/` and the root import the file directly.** No
   source goes through the re-exports any more, only the root's own spec.
3. **Take over PR #3518.** The nightshift run already built this move, with a
   green CI and an approving review. Its commit is cherry-picked onto this
   ticket's branch, with the review's nit fixed (the overlong doc comment,
   which names a direct GPU importer that does not exist: the GPU simulation
   gets the rules through `GridWar`), and #3518 is closed as superseded.

## Acceptance

- `colony-rules.ts` and its spec lie in `state/simulation/`; nothing in the
  sources names `cpu/colony-rules`.
- `grid/grid-war.ts` imports the rules from `../colony-rules`.
- The exports of `bacteria-simulation.ts` and `src/index.ts` are unchanged.
- The engine's specs pass, `golden-replay.spec.ts` and `perf-inputs.spec.ts`
  included and unchanged; lint, `typecheck-specs` and format pass.

## Open questions

None.
