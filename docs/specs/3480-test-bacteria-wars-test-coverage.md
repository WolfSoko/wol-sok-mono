# Spec #3480: Bacteria Wars test coverage, and a CI gate against drops

Issue: [#3480](https://github.com/WolfSoko/wol-sok-mono/issues/3480)

## Goal

Raise the measured test coverage of the two Bacteria Wars apps the issue names,
and make CI fail when it drops.

Measured on `main` (09a4e17a9) before this change:

| Run                                     |  Lines | Branches | Functions |
| --------------------------------------- | -----: | -------: | --------: |
| `bacteria-game-remote:test`             | 94.5 % |   96.8 % |    71.4 % |
| `bacteria-wars-functions:test` (unit)   | 46.4 % |   29.9 % |    34.1 % |
| `bacteria-wars-functions:test-emulator` | 93.3 % |   81.9 % |    91.4 % |

The functions' 46 % is the unit run alone. The Firestore handlers
(`gallery/feature-best.ts`, `boards/rank-endless.ts`, `boards/verify-slice.ts`,
`admin/bans.ts`, …) are tested by the 269 emulator specs (`*.emulator.ts`,
`test-emulator`), which record no coverage today, so the CI table shows them as
untested. The remote's 71 % functions are the route loaders of
`app.routes.ts` (15 arrow functions, none called by a spec) and the lazy
`app` loader of `analytics.ts`.

## Non-goals

- No unit specs with a mocked Firestore for handlers the emulator specs already
  run against a real Firestore: they would test the mock, not the handler.
- No coverage for the game libs (`feat-lazy-bac-game`, the engine, rendering,
  sound): the issue names the two apps only.
- No workspace-wide coverage gate: only the projects of this issue get
  thresholds. Other projects can follow the same pattern later.
- No change to how CI distributes or caches `test`, or the game's rules test
  (`bacteria-game-remote:test-emulator`).

## Decisions

1. **The emulator specs report coverage.** `apps/bacteria-wars-functions/jest.emulator.config.ts`
   sets `collectCoverage: true`, writes `lcov` and `text-summary` to
   `coverage/emulator/apps/bacteria-wars-functions`.
   Reason: they are the functions' real tests; the coverage exists, it is only
   not measured. The folder is a sibling of `test`'s output
   (`coverage/apps/bacteria-wars-functions`), not inside it, so restoring
   `test` from the cache never removes it.
2. **The CI table counts both runs as one row.** `tools/ci/coverage-summary.mjs`
   names a report by the nearest `project.json` along its folder with leading
   folders taken off (`emulator/apps/bacteria-wars-functions` →
   `apps/bacteria-wars-functions`), and merges the reports of one project line
   by line (a line, branch or function counts as covered when any report hit
   it), from the `DA`, `BRDA` and `FN`/`FNDA` records, with each source path
   taken relative to the project (Jest writes it relative to the folder it ran
   in) and a function keyed by its start line and name.
   Reason: one figure per project, the one the issue reads.
   **Changed after review** (question 2789): the spec first assumed that Nx
   Agents run a task without cache on the main job. CI run 49864852108 showed
   the opposite (`Non-cacheable task bacteria-wars-functions:test-emulator was
   executed by worker`), and a task's files reach the main job only through the
   remote cache. So `bacteria-wars-functions:test-emulator` is cacheable, with
   the inputs of the app's `test` and its report folder
   (`{workspaceRoot}/coverage/emulator/{projectRoot}`) as `outputs`; like `test`,
   it no longer reruns when none of its inputs changed. A run where it is not
   affected shows the unit figure alone, as the table already says ("tested or
   restored from the cache").
3. **The gate is Jest's `coverageThreshold`, per Jest config.** Three configs get
   a `global` threshold for `lines`, `branches`, `functions` and `statements`:
   the functions' unit config, the functions' emulator config and the remote's
   config. Each value is the figure reached on this branch, rounded down to a
   whole percent.
   Reason: Jest fails the run itself, on the worker that runs it, with a
   message naming the measure; no new script, no baseline file. The unit `test`
   enforces it where coverage is on: CI's `ci` configuration (`coverage: true`);
   the emulator run collects coverage always, so it enforces it locally too.
   Rounding down leaves less than one point of room, so moving code between
   files does not fail a PR, while a real drop does. Raising coverage later
   means raising the number in the same PR.
4. **Coverage counts every source file, not only those a spec loads.** The
   functions' unit config sets `collectCoverageFrom` to `src/**/*.ts` without
   specs, emulator specs and `src/testing/**`; the emulator config repeats the
   list (Jest loads a TS config as native ESM, so importing the sibling would
   need a `.ts` extension `tsconfig.spec.json` refuses). The remote's config
   does the same for `src/**/*.ts` without specs, `test-setup.ts` and
   `main.ts` (only the bootstrap call, which needs the page; the e2e runs it),
   and its app config and root component get a spec.
   Reason: without it a new file no spec imports is not counted, and the gate
   misses it; the fakes in `src/testing/` are test code and would inflate the
   figure.
5. **The remote's missing functions get specs.** A new
   `apps/bacteria-game-remote/src/app/app.routes.spec.ts` resolves every
   route's `loadComponent`/`loadChildren` and checks what it loads (the privacy
   and legal notice components, the watch page, the admin routes, the game
   routes); `analytics.spec.ts` gets a case that runs the lazy `app` loader.
6. **The functions redeploy once.** `jest.emulator.config.ts` is a production
   input of `bacteria-wars-functions` (only `jest.config.*` is excluded), so
   this PR, and any later threshold change in that file, releases the
   functions with unchanged code. Renaming the file would make the Jest plugin
   infer a second `test` target; accepted as it is.
7. **Docs.** `CLAUDE.md` (Testing, Cloud Functions) says that the three configs
   carry a coverage gate, that the emulator run reports coverage and that the
   table merges both runs.

## Acceptance

1. The CI coverage table shows one `bacteria-wars-functions` row that merges
   unit and emulator coverage, with lines at 90 % or more.
2. `bacteria-game-remote` reaches 90 % or more functions coverage; lines and
   branches do not drop.
3. `npx nx test bacteria-wars-functions -c ci` and
   `npx nx test bacteria-game-remote -c ci` pass, and fail with a threshold
   message when coverage falls below the threshold (checked by a temporary
   higher threshold).
4. `npx nx test-emulator bacteria-wars-functions` passes, writes
   `coverage/emulator/apps/bacteria-wars-functions/lcov.info`, and fails below
   its threshold (checked the same way).
5. `npx nx test tools` passes, with cases for the merge (a line hit in only one
   report counts once and as covered) and for naming a report in a subfolder.
6. Lint, typecheck and format pass for the touched projects.

## Open questions

- Whether a later issue should give every project a threshold (the same three
  lines in each `jest.config`), or a ratchet script for the whole table.
  Left out here; raised as a follow-up if the manager wants it.
