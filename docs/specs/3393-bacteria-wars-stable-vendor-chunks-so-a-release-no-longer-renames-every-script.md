# Spec #3393: stable vendor chunks, so a release no longer renames every script

## Goal

A game-lib change renames only the scripts whose content changed, so a
release costs returning PWA players about the federated 1.6 MB or less,
instead of all 3.9 MB the service worker prefetches again today.

## Where the renames come from

Measured on `main` (53ed9db93), `bacteria-game-remote:esbuild:production`
built twice in the same checkout, the second time with
`EVOLUTION_WAIT_MS` in `libs/features/lazy/bacteria-game/src/lib/evolution.service.ts`
changed from 3000 to 3001. Two builds of one commit are byte-identical.

- `@angular/build` 22.3 runs a chunk optimizer (rolldown) after esbuild
  whenever a production build has 3 or more lazy chunks
  (`NG_BUILD_OPTIMIZE_CHUNKS`, default threshold 3; `execute-build.js`,
  `chunk-optimizer.js`). It folds every module the start reaches, Angular
  included, into `main-*.js`, and lets the lazy chunks import those symbols
  from `main`. Today 43 of the 50 scripts import `main`.
- `main` holds the `import()` of the game's route chunk, so a game change
  gives `main` a new name, and with it every chunk that imports `main`:
  46 of 50 scripts renamed, 3.94 MB of 4.03 MB.

With the optimizer off (`NG_BUILD_OPTIMIZE_CHUNKS=false`) esbuild's own
code splitting stays: Angular, Material, Firebase and the start sit in
shared chunks that import nothing volatile, and no chunk imports `main`.

| change                                       | optimizer on (today)                | optimizer off                                         |
| -------------------------------------------- | ----------------------------------- | ----------------------------------------------------- |
| game lib constant                            | 46/50 files, 3.94 MB                | 7/83 files, 1.21 MB                                   |
| release only (`version.json`)                | not measured                        | 1/83 files (`main`), 0.17 MB                          |
| engine constant (`DEFAULT_CROSSHAIR_SPEED`)  | all                                 | 59/83 files, 3.33 MB                                  |
| start (`index.html`'s static import closure) | 1 file, 936 kB raw, 250 kB transfer | 19 files, 922 kB raw, 263 kB transfer, import depth 2 |
| all scripts                                  | 4.03 MB                             | 4.07 MB                                               |

## Decisions

1. **Turn Angular's chunk optimizer off for the game app** with
   `NG_BUILD_OPTIMIZE_CHUNKS=false` in `apps/bacteria-game-remote/.env`.
   The builder has no option for it, only this environment variable. Nx
   loads a project's `.env` into each of its tasks (the root `.env` sets
   `NX_ADD_PLUGINS` the same way), so `esbuild`, `esbuild-e2e` and `serve`
   all get it, locally, in CI and on Nx Cloud agents. The file is a
   project file, so it's an input of the build and the deploy too. The other
   apps keep the optimizer: none is a PWA that prefetches every script.
2. **A build check keeps it that way**: `tools/bacteria-game/check-stable-chunks.mjs`
   fails the production `build` when any script of the build imports the
   script `index.html` starts (`main-*.js`), statically or with `import()`.
   It runs after `check-lazy-admin.mjs`. With the optimizer on it reports
   43 scripts. A later Angular version that changes the variable or the
   default trips it.
3. **No lazy app shell (idea 1).** With the optimizer on it doesn't help:
   `main` still names the chunk behind its `import()`, which names the game
   chunk, and every chunk still imports Angular from `main`. With the
   optimizer off it isn't needed for a game change.
4. **The service worker keeps prefetching every script (idea 3).** A lazy
   group for the big chunks would only move the download to the next start
   of the game, which loads them all. It would also break the game offline
   after an update. `ngsw-config.json` stays as it is.
5. **The start's import depth is 2**: `main` imports all 18 start chunks
   directly. A first visit costs one more round trip than the single `main`
   did. A returning player's start comes from the service worker's cache. No
   `modulepreload` hints: Angular leaves them out with a service worker,
   and depth 2 gains little from them.
6. **Budgets stay as they are.** Each one still passes: initial 1.03 MB
   (baseline 1032 kB), the largest script (the game chunk) 810 kB
   (baseline 957 kB), all scripts 4.07 MB (baseline 3925 kB, warning at
   +5%, as Angular counts it). The raw start shrinks by 14 kB. The estimated
   transfer grows by 13 kB, since 19 files compress less well than one.

## Non-goals

- **Engine changes.** An engine change still renames 59 files (3.33 MB),
  because the start reaches the engine's main entry
  (`@wolsok/feat-shared-bacteria-engine`). Three things reach it: the app's
  `app.routes.ts` (route paths), and in the start entry of the game lib
  `i18n.service.ts`, `install-offer.service.ts` and `site-footer.component.ts`.
  So about 170 kB of the engine (the simulation, the levels, replays) land in
  a start chunk that also holds Angular CDK modules (`bidi`, `private`), and
  every chunk that imports one of those renames. `"sideEffects": false` on
  the engine changes nothing. The fix is to keep the start to narrow engine
  entries, which is a refactor of the engine's and the game lib's entries.
  This goes to the manager as a follow-up.
- Other apps' chunking, and federation.

## Acceptance

1. The issue's method (one game-lib constant changed, two
   `bacteria-game-remote:esbuild:production` builds in one checkout, the
   hashed `.js` names diffed) renames 1.6 MB or less.
2. A change of `version.json` alone renames only `main-*.js`.
3. `npx nx build bacteria-game-remote` passes its budgets, keeps their
   values, and passes `check-lazy-admin.mjs` and `check-stable-chunks.mjs`.
   The start's raw size (`Initial total`) isn't above today's 1.04 MB.
4. `check-stable-chunks.mjs` has a `node --test` spec (`tools` project). It
   fails on a build with the optimizer on (fixture, and checked once by hand
   on a real build with `NG_BUILD_OPTIMIZE_CHUNKS=true`).
5. The service worker spec (`src/service-worker.spec.ts`) and the app's
   other specs stay green; `ngsw-config.json` is unchanged.
6. The game's e2e (`e2e-ci`, the game served from `esbuild-e2e`) is green in
   CI, so the start from 19 scripts works.
7. After the deploy, the live site serves the build with no script that
   imports `main`.

## Open questions

- None for this PR. The engine follow-up's scope (narrow engine entries for
  the start) is for the manager to place.
