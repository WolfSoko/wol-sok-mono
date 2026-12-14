# Plan #3393: stable vendor chunks for the game's PWA

Spec: `docs/specs/3393-bacteria-wars-stable-vendor-chunks-so-a-release-no-longer-renames-every-script.md`.

1. **The build check, test first.** `tools/bacteria-game/check-stable-chunks.test.mjs`
   (`node:test`, fixtures from `tools/build-checks/dist-fixture.mjs`):
   passes when no script imports `main-M.js`. Fails (exit 1) and names
   every script that imports it, statically or with `import()`. Exit 2 for
   a missing dist folder or `index.html`. Then
   `tools/bacteria-game/check-stable-chunks.mjs`, which takes `indexScripts`
   from `tools/build-checks/eager-sources.mjs` and a new exported
   `relativeImports(code)` (static and dynamic, the regexes the module
   already has; a case in `eager-sources.test.mjs`).
   Checks: `npx nx test tools`, `npx nx run tools:typecheck-tools`, lint.
   Commit: `feat(tools): check that no chunk of the game imports its main script`.
2. **Optimizer off, and the check in the production build.**
   `apps/bacteria-game-remote/.env` (`NG_BUILD_OPTIMIZE_CHUNKS=false`, with
   a comment on why). In `project.json`, `build:production` runs
   `check-stable-chunks.mjs` after `check-lazy-admin.mjs`. Verify:
   `npx nx build bacteria-game-remote` (budgets, both checks), the check
   against a build with `NG_BUILD_OPTIMIZE_CHUNKS=true` (fails, 43
   scripts), `nx show` / the task hash includes the `.env`.
   `npx nx test bacteria-game-remote` (service worker spec, `e2e-build.spec.ts`).
   Commit: `perf(bacteria-game-remote): keep vendor chunks stable across releases (#3393)`.
3. **Docs.** Root `CLAUDE.md`: the `bacteria-game-remote` standalone PWA
   line names the `.env` and the check. The `tools/build-checks` header
   comment names the new user. In the commit of step 2.
4. **Measure** (PR description): the game-lib and `version.json` renames
   with the spec's method, on the branch's head.
