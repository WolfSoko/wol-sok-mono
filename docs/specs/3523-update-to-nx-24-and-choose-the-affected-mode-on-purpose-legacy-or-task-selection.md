# Spec #3523: update to Nx 24 and choose the affected mode on purpose

Issue: [#3523](https://github.com/WolfSoko/wol-sok-mono/issues/3523). Two steps, each its own PR, "Part of #3523". This PR is step 1; step 2 gets its own spec section and draft once step 1 is deployed.

## Goal

1. `main` runs on Nx 24 with its migrations applied, and `nx.json` keeps today's affected mode explicitly (`affected.legacy: true`).
2. The affected mode is then decided from a measured comparison, not from a changed default.

## Non-goals

- Switching to task selection in step 1. An Nx major and a different choice of CI tasks in one PR would leave a missing check with two possible causes.
- Other updates `nx migrate` proposes beside Nx (Storybook, `angular-eslint`, `nx-cloud`, `@eslint/js`). Renovate brings those.
- Narrower target inputs, which would raise the gain of task selection.

## Measured on a trial branch (2026-12-25, Nx 23.3.3 against 24.1.1)

`nx graph --file` before and after the update, compared target by target:

- **The readiness gate of the e2e servers is gone.** `@nx/playwright` no longer infers `e2e--wait-for-webserver` unless its option `waitForWebServer` is set. The e2e tasks depend on their servers with `waitFor: "ready"` instead. A server without a `readyWhen` counts as ready as soon as it has started, and Nx's migrations add none to `serve` of `angular-examples`, `pacetrainer` and `rollapolla-analog`, nor to the emulators.
- **`-c ci` breaks the three Vitest libs if migrated as Nx does it.** `@nx/vitest:test` is removed; the inferred target runs the Vitest CLI and inherits `codeCoverage: true` from `targetDefaults.test`, which Vitest refuses (``Unknown option `--codeCoverage` ``).
- **`typecheck` comes from `@nx/js/typescript`** and covers 20 projects more than the two Analog apps (the CDK apps and some libs, among others). All 22 pass. Two add nothing and are excluded (D2).
- **`nx affected --explain` is refused with `affected.legacy`,** but `NX_LEGACY_AFFECTED=false` overrides `nx.json`, so `release-affected.mjs`, which sets it for its own call, is not affected.
- **`tools:test` and `tools-deploy:test` run in both modes** after a change to `apps/pacetrainer/project.json` (`nx affected -t test --files=… --graph`). Step 2 measures the other guards.
- **`@nx/jest`'s init generator always computes a project graph.** The specs of `nx-aws-cdk-v2` run it on a virtual workspace and got this repository's graph, which took them from 4 to 37 seconds and past Jest's timeout. Their `test-setup.ts` now gives them an empty graph.
- **Inferred targets change in small ways without effect here:** the e2e tasks take the variable `CI` as an input, `lint-templates` names its output differently, `serve-static` of the two Analog apps depends on `build`, and their `dev` and `preview` get a `readyWhen`. The Jest targets lose the `codeCoverage` flag they ignored (D3).
- The generators reorder unrelated keys in seven `project.json` files.

## Decisions

### D1: Nx 24.1.1, not 24.2.1

24.2.0 and 24.2.1 came out on 2026-12-23. 24.1.1 has been out since 2026-12-03 and is the last patch of the release #3296 was built for. Renovate raises 24.2 as an ordinary minor update.

### D2: apply the migrations by hand, using their output as the reference

As in #3444. The result of each migration that changed something:

| Migration                                              | Applied as                                                                                                                                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `24-0-0-enable-legacy-affected`                        | as generated                                                                                                                                                                        |
| `@nx/angular` / `@nx/web` `add-ready-when-signal`      | `readyWhen: { signal: true }` on the same targets, without the key reordering                                                                                                       |
| `@nx/vitest` `remove-deprecated-executors`             | D3                                                                                                                                                                                  |
| `@nx/vite` `register-typescript-plugin-for-typecheck`  | as generated, with an `exclude`: 18 more projects are type-checked. Left out are `tools`, which has `typecheck-tools`, and `nx-aws-cdk-v2-e2e`, whose `tsconfig.json` names no file |
| `@nx/vite` `add-ready-signal-plugin`                   | not applied: it only serves the inferred `dev` and `preview` targets, which nothing waits for, and would put an Nx plugin into the production Vite configs                          |
| `@nx/angular` `remove-scam-generator-defaults`         | as generated                                                                                                                                                                        |
| `@nx/esbuild` `add-dependent-tasks-output-files-input` | as generated, on `bacteria-wars-functions:build`                                                                                                                                    |

`migrations.json` and `tools/ai-migrations/` are not committed.

### D3: Vitest targets come from the plugin, with defaults of their own

`spa-cdk-stack`, `shared-analytics` and `shared-data-access` lose their `test` block; the `@nx/vitest` registration already in `nx.json` infers it (`testMode: "run"`, so it never watches). `targetDefaults.test` gets an entry filtered to `@nx/vitest` with the inputs and the `ci` coverage flag the executor key held. `codeCoverage` moves from the unfiltered entry to one filtered to `@analogjs/vitest-angular:test`, the only targets that read it. The `watch` configuration goes; `npx vitest` in the lib does the same.

### D4: every server an e2e task waits for has a `readyWhen`

- Nx signals readiness itself for `@angular/build:dev-server` and `@nx/web:file-server` (`signal: true`).
- The others get the URL their `playwright.config.ts` names: `serve` of `angular-examples`, `pacetrainer` and `rollapolla-analog`, `rollapolla-analog:auth-emulator` and `bacteria-game-remote:firebase-emulators`. The two slowest keep the 12 minutes their Playwright configs allow in CI; Nx's default is 10.

`nxServer` keeps waiting for the URL inside a Playwright task, so a spec still finds a booted server where Nx restarts one between two batches. Setting `waitForWebServer: true` would keep the old gate, but that is the path Nx has left as an option, and it caused #3120.

Without the gate's extra delay, two first RollaPolla tests passed only on a retry in CI (none in four runs on Nx 23). Vite's dev server answered, then found two CDK entries Angular Material imports (`@angular/cdk/scrolling`, `@angular/cdk/text-field`), bundled again and reloaded the page under the test. `optimizeDeps.include` now names them, so the bundle is complete on the first pass.

A test in `shared-e2e-server` fails on an `nxServer` target without a `readyWhen`, or with a URL other than the one the Playwright config names.

### D5: the mode is kept by a test, the reason is in `CLAUDE.md`

JSON takes no comment. `tools/ci/affected-mode.test.mjs` fails when `affected.legacy` is not `true`, and says why: guards rely on it until step 2 has measured them.

## Step 2 (own PR)

For a sample of merged PRs, list the tasks `nx affected` picks in each mode and look at every task only the legacy mode runs. Check each guard named in the issue. Then either remove `affected.legacy` and give the guards what they need, or keep it with the numbers as the reason.

## Acceptance of step 1

1. `npx nx --version` is 24.1.1, and every `@nx/*` package matches.
2. `nx.json` holds `affected.legacy: true`, and the test of D5 fails without it.
3. The task graph differs from Nx 23 only as listed above.
4. A change to `apps/pacetrainer/project.json` still selects `tools:test` and `tools-deploy:test`.
5. CI is green on the Nx Cloud workers, every e2e suite included, and the coverage table still lists the three Vitest libs.
6. `release-affected.test.mjs` passes on Nx 24, format check included.
7. #3296 is closed as superseded after the merge.

## Risks

- **The release deploys every app**, since the lockfile and `nx.json` change. Expected, and the same for every Nx update.
- **Readiness across Nx Cloud workers** cannot be tested locally. The PR's CI run is the test. If it fails, `waitForWebServer: true` restores the old gate.

## Open questions

None for step 1.
