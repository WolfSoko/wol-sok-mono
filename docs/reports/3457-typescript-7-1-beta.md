# TypeScript 7.1 beta: findings for #3457

**Short answer: the workspace's Angular apps do not build on TypeScript 7.1 beta.** The `typescript@7.1.0-beta` package no longer exposes the TS 5/6 JavaScript compiler API from its main entry (`require('typescript')` returns only `version` and `versionMajorMinor`; the new API lives in `typescript/sync`, `/async`, `/ast`, …). Every tool that drives the compiler through that API fails before it compiles anything: the Angular compiler, the Nx project graph, ts-jest, Analog's Vite plugin and Nx's oxlint boundary plugin. Only tools that never load the compiler API run: the `tsc` binary, `tsx`, esbuild, Vitest's own transform and `oxlint-tsgolint`.

What does work is the hybrid that ts-jest's own error message recommends: `typescript` aliased to `@typescript/typescript6` (the 6.0 JS API, for Angular, Nx and ts-jest) and TypeScript 7.1 installed beside it under a second name (`typescript7`) for `tsc`. (ts-jest's message names that second package `@typescript/native`, which npm does not have; the name is free.) With it, every project's `build`, `test` and `lint` pass, Angular output is unchanged (`portfolio`: identical scripts and styles) and type checks get **3.5× faster through Nx and 5.5× faster summed per config**, with one real new error.

## Setup

|                     |                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tried               | `typescript@7.1.0-beta` (npm tag `beta`, 2026-12-14; the 7.1 RC `7.1.1-rc` was not tried)                                                                                                              |
| Base                | `main` at `684385d` (74.224.0): Angular 22.3.0, Nx 23.3.3, TypeScript 6.0.3, Node 24.22.3                                                                                                              |
| Override (pure 7.1) | `devDependencies.typescript` and `overrides.typescript` set to `7.1.0-beta`; all 44 `typescript` entries of `npm ls` resolved to it                                                                    |
| Override (hybrid)   | `"typescript": "npm:@typescript/typescript6@6.0.2"` and `"typescript7": "npm:typescript@7.1.0-beta"`                                                                                                   |
| Peer warnings       | none printed: the root `.npmrc` sets `legacy-peer-deps=true`. Angular 22.3 (`@angular/compiler-cli`, `@angular/build`, `ng-packagr`) declares `typescript >=6.0 <6.1`, so a strict install refuses 7.1 |
| Where               | a throwaway `git worktree` in the session's scratchpad, removed afterwards; nothing of it is committed                                                                                                 |
| Machine             | cloud session container, 4 cores; timings are single runs, sequential, same sources for both compilers                                                                                                 |

## Results by area (pure TypeScript 7.1 beta)

| Area                                                               | Result                                                                                               | Error                                                                                                                                                                                                                                                                                                         | Cause                                                                                                                                           | Fix needs                                                                                                                            |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Nx project graph (every `nx` command)                              | **breaks**                                                                                           | `Failed to load 1 Nx plugin(s): @nx/storybook/plugin: Cannot convert undefined or null to object`; without that plugin: `Cannot read properties of undefined (reading 'ES2018')` in `nx/src/plugins/js/utils/register.js` (`readCompilerOptionsWithSwc`) for every `playwright.config.ts`                     | Nx reads `ts.ScriptTarget` and parses tsconfigs through the TS API to load `.ts` config files                                                   | an Nx release that loads configs without the TS 6 API (the Nx 24 update #3296 mentions TS 7 fixes; not verified here), or the hybrid |
| Angular compiler (`ngc`, `@angular/build`, ng-packagr)             | **breaks**                                                                                           | `TypeError: ts2.parseCommandLine is not a function` (`ngc`); `readConfiguration()`: `Cannot read properties of undefined (reading 'Error')`                                                                                                                                                                   | `@angular/compiler-cli` is built on `ts.createProgram` and friends                                                                              | an Angular release that supports TS 7 (Angular 22 declares `>=6.0 <6.1`); until then the hybrid                                      |
| Analog / Vite apps (`pacetrainer`, `rollapolla-analog`)            | **breaks**                                                                                           | `vite build`: `TypeError: Cannot read properties of undefined (reading 'Error')`                                                                                                                                                                                                                              | `@analogjs/vite-plugin-angular` calls `@angular/compiler-cli`                                                                                   | as Angular                                                                                                                           |
| esbuild apps, Native Federation                                    | **breaks**                                                                                           | not reachable: the federation build runs `@angular/build:application` (ngc) and the Nx executors                                                                                                                                                                                                              | as Angular and Nx                                                                                                                               | as Angular and Nx                                                                                                                    |
| Jest (ts-jest, every Jest project)                                 | **breaks**                                                                                           | `The TypeScript compiler "typescript" (version 7.1.0-beta) does not expose the JavaScript compiler API required by ts-jest. To use TypeScript 7 for project type-checking, install it as "@typescript/native" and alias "@typescript/typescript6" as "typescript" for ts-jest.`                               | ts-jest transpiles through the TS API                                                                                                           | the hybrid (ts-jest's own advice)                                                                                                    |
| Vitest (`spa-cdk-stack`)                                           | **partly**: 3 of 4 files, 81 tests pass                                                              | `default.getParsedCommandLineOfConfigFile is not a function` in `src/package-format.spec.ts`                                                                                                                                                                                                                  | that spec uses the compiler API itself                                                                                                          | code change in the spec (new `typescript/sync` API) or the hybrid                                                                    |
| Specs and a test helper using the compiler API                     | **break**                                                                                            | `Property 'createProgram' does not exist` (`bacteria-engine/src/entries.spec.ts`), `'preProcessFile'` (`bacteria-game/src/lib/menu-boundaries.spec.ts`), `'transpileModule'` (`nx-aws-cdk-v2/src/testing/generated-test.ts`), `getParsedCommandLineOfConfigFile` (`spa-cdk-stack/src/package-format.spec.ts`) | the specs import `typescript`                                                                                                                   | rewrite on the 7.x API, or keep them on `@typescript/typescript6`                                                                    |
| `tools` project, `node --test`                                     | **breaks** where a test imports `typescript`                                                         | `ts.getParsedCommandLineOfConfigFile is not a function` (`tools/ci/script-tsconfig.test.mjs`); every test that runs `nx` breaks with the graph                                                                                                                                                                | as above                                                                                                                                        | as above                                                                                                                             |
| `tsx` scripts                                                      | **works**                                                                                            | —                                                                                                                                                                                                                                                                                                             | tsx transpiles with esbuild                                                                                                                     | —                                                                                                                                    |
| oxlint type-aware lint                                             | **breaks**                                                                                           | `Failed to load JS plugin: @nx/oxlint/boundaries-plugin — Cannot read properties of undefined (reading 'Intrinsic')`                                                                                                                                                                                          | the Nx boundary plugin reads TS types through the API; `oxlint-tsgolint` itself carries its own Go compiler and does not depend on `typescript` | an `@nx/oxlint` release                                                                                                              |
| `tsc --noEmit` (`typecheck`, `typecheck-specs`, `typecheck-tools`) | **works** except the `crossOrigin` line, 5.5× faster; the compiler-API specs fail, see the row above | one new error, see below                                                                                                                                                                                                                                                                                      | —                                                                                                                                               | one code change                                                                                                                      |

### The one real code break

```
libs/features/lazy/tensorflow-examples/src/lib/tensorflow-examples/learned-digits/mnist-data.service.ts(53,7):
error TS2322: Type '""' is not assignable to type '"anonymous" | "use-credentials" | null'.
```

TypeScript 7.1's DOM lib types `HTMLImageElement.crossOrigin` as `"anonymous" | "use-credentials" | null` (6.0: `string | null`). `img.crossOrigin = ''` means `anonymous` in the HTML spec, so `img.crossOrigin = 'anonymous'` fixes it without a change in behaviour. It also fails `angular-examples`' type check, which includes that lib.

## Hybrid: TypeScript 6 API for the tools, TypeScript 7.1 for `tsc`

| Check                                                                                           | Result                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx show projects`                                                                              | works (graph builds)                                                                                                                                                                                                                                                                                                               |
| `nx run portfolio:build` (Angular, prerender), TS 6.0.3 against the hybrid in the same worktree | works; every script and stylesheet byte-identical (`diff -r`), only two prerendered HTML pages differ, and they differ between two TS 6.0.3 builds as well; build time 7.0 s and 9.4 s (TS 6.0.3) against 7.9 s and 7.8 s (hybrid). The hybrid's `@typescript/typescript6@6.0.2` reports itself as TypeScript 6.0.3 (`ts.version`) |
| `nx run-many -t typecheck-specs --parallel=4` with `tsc` → TS 6.0.3                             | 65 projects, **61.8 s** wall-clock, all pass                                                                                                                                                                                                                                                                                       |
| `nx run-many -t typecheck-specs --parallel=4` with `tsc` → TS 7.1 beta                          | 65 projects, **17.7 s** wall-clock (**3.5×**), 2 fail, `feat-lazy-tf-examples` and `angular-examples`, both on the `crossOrigin` line (the shell's specs include that lib; its missing `version-tag.generated` of the per-tsconfig run does not occur here, since Nx runs `generate-version` first)                                |
| `tsc --noEmit` per tsconfig, 131 configs, sequential                                            | **208.9 s → 38.0 s (5.5×)**; per config 3.7× to 8.2×, the largest (`bacteria-game` specs) 7.7 s → 1.2 s                                                                                                                                                                                                                            |

Angular build times do not change in the hybrid (the `portfolio` timings above are within noise): ngc still compiles through the TS 6 API. The gain is in every target that runs `tsc` itself.

## Per project

**Pure TypeScript 7.1 beta:** no project's `build`, `test`, `lint` or `typecheck` runs through Nx, since no `nx` command gets past the project graph (first row of the area table). Below Nx, each target behaves as its area row says: Angular, Nx, ts-jest and the oxlint boundary plugin fail; `tsc`, `tsx` and Vitest (except the one compiler-API spec) run.

**Hybrid:** `nx run-many -t build,test,lint --exclude=bacteria-wars-android --skip-nx-cache` passed for all 75 projects and the 5 tasks they depend on (742 s, 3 in parallel; `bacteria-wars-android` (Gradle) and `bacteria-wars-cinematic` (Blender) have no such targets). `typecheck-specs` ran with TS 7.1's `tsc` as above. The typecheck column is `typecheck-specs` through Nx; for `tools` (`typecheck-tools`) and the `typecheck` of `pacetrainer` and `rollapolla-analog` it is their `tsc --noEmit` run per tsconfig (table at the end). `—` means the project has no such target; `e2e` and `deploy` were not run.

| Project                                  | build | typecheck (TS 7.1 `tsc`)               | test  | lint  |
| ---------------------------------------- | ----- | -------------------------------------- | ----- | ----- |
| `angular-examples`                       | works | breaks: `crossOrigin`                  | works | works |
| `angular-examples-cdk`                   | —     | works                                  | works | works |
| `bacteria-game-remote`                   | works | works                                  | works | works |
| `bacteria-game-remote-cdk`               | —     | works                                  | works | works |
| `bacteria-wars-functions`                | works | works                                  | works | works |
| `feat-api-account`                       | works | —                                      | —     | works |
| `feat-api-auth`                          | works | works                                  | works | works |
| `feat-bacteria-rendering`                | works | works                                  | works | works |
| `feat-bacteria-sound`                    | works | works                                  | works | works |
| `feat-lazy-bacteria-game`                | works | works                                  | works | works |
| `feat-lazy-bacteria-wars-admin`          | —     | works                                  | works | works |
| `feat-lazy-fluid-sim`                    | works | works                                  | works | works |
| `feat-lazy-fourier-analysis`             | works | works                                  | works | works |
| `feat-lazy-gravity-rocks`                | works | works                                  | works | works |
| `feat-lazy-poisson`                      | works | works                                  | works | works |
| `feat-lazy-react-diff`                   | works | works                                  | works | works |
| `feat-lazy-shader-examples`              | works | works                                  | works | works |
| `feat-lazy-some-gpu-calculation`         | works | works                                  | works | works |
| `feat-lazy-tf-examples`                  | works | breaks: `crossOrigin`                  | works | works |
| `feat-lazy-wasm-test`                    | works | works                                  | works | works |
| `feat-lazy-web-gl`                       | works | works                                  | works | works |
| `feat-shared-bacteria-art`               | works | works                                  | works | works |
| `feat-shared-bacteria-engine`            | works | works                                  | works | works |
| `feat-shared-fluid-sim`                  | works | works                                  | works | works |
| `feat-shared-reaction-diffusion-kernels` | works | —                                      | —     | works |
| `federation-shared-singletons`           | —     | —                                      | works | works |
| `fib-wasm`                               | works | —                                      | —     | works |
| `fib-wasm-api`                           | works | works                                  | works | works |
| `fourier-analysis-remote`                | works | works                                  | works | works |
| `fourier-analysis-remote-cdk`            | —     | works                                  | works | works |
| `headline-animation`                     | works | works                                  | works | works |
| `infra-firebase-domain-cdk`              | —     | works                                  | works | works |
| `math`                                   | works | works                                  | works | works |
| `neural-networks`                        | works | works                                  | works | works |
| `nx-aws-cdk-v2`                          | works | works                                  | works | works |
| `nx-aws-cdk-v2-e2e`                      | —     | works                                  | —     | works |
| `oxlint-workspace-rules`                 | —     | —                                      | works | works |
| `pacetrainer`                            | works | works (`typecheck-specs`, `typecheck`) | works | works |
| `pacetrainer-cdk`                        | —     | works                                  | works | works |
| `portfolio`                              | works | works                                  | works | works |
| `portfolio-cdk`                          | —     | works                                  | works | works |
| `rollapolla-analog`                      | works | works (`typecheck-specs`, `typecheck`) | works | works |
| `shader-examples-remote`                 | works | works                                  | works | works |
| `shader-examples-remote-cdk`             | —     | works                                  | works | works |
| `shared-analytics`                       | works | works                                  | works | works |
| `shared-data-access`                     | works | works                                  | works | works |
| `shared-e2e-server`                      | —     | works                                  | works | works |
| `shared-error-reports`                   | —     | works                                  | works | works |
| `shared-firebase-emulator`               | —     | works                                  | works | works |
| `shared-legal`                           | —     | works                                  | works | works |
| `shared-theme`                           | —     | works                                  | works | works |
| `spa-cdk-stack`                          | works | works                                  | works | works |
| `test-helper`                            | works | works                                  | works | works |
| `tools`                                  | —     | works (`typecheck-tools`)              | works | works |
| `tools-deploy`                           | —     | works                                  | works | works |
| `tools-federation`                       | —     | —                                      | —     | works |
| `tools-relay`                            | —     | works                                  | works | works |
| `tools-vite`                             | —     | —                                      | —     | works |
| `ui-kit`                                 | works | works                                  | works | works |
| `utils-browser-storage`                  | works | works                                  | works | works |
| `utils-decorators`                       | works | works                                  | works | works |
| `utils-gpu-calc`                         | works | works                                  | works | works |
| `utils-i18n`                             | works | works                                  | works | works |
| `utils-json`                             | works | works                                  | works | works |
| `utils-measure-fps`                      | works | works                                  | works | works |
| `utils-operators`                        | works | works                                  | works | works |
| `utils-p5-translations`                  | works | works                                  | works | works |
| `utils-stale-bundle`                     | works | works                                  | works | works |
| `utils-time`                             | works | works                                  | works | works |
| `utils-version`                          | —     | works                                  | works | works |
| `wolsok`                                 | —     | —                                      | —     | works |
| `ws-gl`                                  | works | works                                  | works | works |
| `ws-loading-wave`                        | works | works                                  | works | works |
| `ws-thanos`                              | works | works                                  | works | works |
| `ws-thanos-test-app`                     | works | —                                      | —     | works |

## What it would take

1. **Now, without waiting for anyone:** the hybrid. Alias `typescript` to `@typescript/typescript6`, add `"typescript7": "npm:typescript@7.1.0-beta"`, and change the command of `typecheck-specs` (`tools/nx/typecheck-specs.mjs`, today a bare `tsc -p …`), `typecheck-tools` and the `@nx/vite` `typecheck` to the measured `node node_modules/typescript7/bin/tsc -p {projectRoot}/tsconfig.spec.json --noEmit`: both packages declare a `tsc` bin, so `node_modules/.bin/tsc` is whichever npm linked last and must not be relied on. Fix the `crossOrigin` line. The change touches the root `package.json` and the lockfile, which keeps Nx's verdict in `release-affected.mjs` and redeploys every app: one more reason to wait for a stable 7.1. Open question: whether `oxlint-tsgolint` (already TS 7 semantics) and the Angular language service stay consistent with it.
2. **Angular builds on TS 7:** an Angular release whose compiler supports TS 7 (Angular 22 caps at `<6.1`).
3. **Nx on pure TS 7:** an Nx release whose config loader and plugins (`@nx/storybook`, `@nx/oxlint` boundaries) no longer need the TS 6 API; #3296 (Nx 24) is the place to check.
4. **Our own specs:** three specs, one test helper (`nx-aws-cdk-v2/src/testing/generated-test.ts`) and one tools test use the compiler API; they move to the 7.x API (`typescript/sync`) or stay on `@typescript/typescript6`.

## Per tsconfig: `tsc --noEmit`, TypeScript 6.0.3 vs 7.1 beta

Both columns ran on the same sources with the TS 7.1 install's `node_modules`. The `apps/angular-examples` configs report a missing generated file (`version-tag.generated`, written by `generate-version`, which the Nx run includes) on both compilers, and on TS 7.1 also the `crossOrigin` line of the tensorflow lib they include (TS 6.0.3: 1 error, TS 7.1: 2); and the four spec configs that use the compiler API (three specs, one test helper) fail on both because the 6.0.3 binary read TS 7.1's type declarations; on a clean 6.0.3 install they pass (green `main`).

<details>
<summary>131 tsconfigs</summary>

| tsconfig                                                     | TS 6.0.3 (s) | TS 7.1 beta (s) | speed-up | TS 7.1 result (pure install)                            |
| ------------------------------------------------------------ | -----------: | --------------: | -------: | ------------------------------------------------------- |
| `apps/angular-examples-cdk/tsconfig.app.json`                |         3.17 |            0.65 |     4.9x | works                                                   |
| `apps/angular-examples-cdk/tsconfig.spec.json`               |         0.79 |            0.15 |     5.3x | works                                                   |
| `apps/angular-examples/tsconfig.app.json`                    |         3.11 |            0.51 |     6.1x | breaks: `crossOrigin` (via tensorflow lib)              |
| `apps/angular-examples/tsconfig.spec.json`                   |         3.84 |            0.70 |     5.5x | breaks: `crossOrigin` (via tensorflow lib)              |
| `apps/bacteria-game-remote-cdk/tsconfig.app.json`            |         3.21 |            0.63 |     5.1x | works                                                   |
| `apps/bacteria-game-remote-cdk/tsconfig.spec.json`           |         0.67 |            0.15 |     4.5x | works                                                   |
| `apps/bacteria-game-remote/tsconfig.app.json`                |         4.30 |            0.67 |     6.4x | works                                                   |
| `apps/bacteria-game-remote/tsconfig.spec.json`               |         5.64 |            0.80 |     7.0x | works                                                   |
| `apps/bacteria-wars-functions/tsconfig.app.json`             |         3.13 |            0.38 |     8.2x | works                                                   |
| `apps/bacteria-wars-functions/tsconfig.spec.json`            |         3.90 |            0.52 |     7.5x | works                                                   |
| `apps/fourier-analysis-remote-cdk/tsconfig.app.json`         |         3.96 |            0.88 |     4.5x | works                                                   |
| `apps/fourier-analysis-remote-cdk/tsconfig.spec.json`        |         0.96 |            0.17 |     5.6x | works                                                   |
| `apps/fourier-analysis-remote/tsconfig.app.json`             |         1.42 |            0.22 |     6.5x | works                                                   |
| `apps/fourier-analysis-remote/tsconfig.spec.json`            |         1.31 |            0.29 |     4.5x | works                                                   |
| `apps/nx-aws-cdk-v2-e2e/tsconfig.spec.json`                  |         1.09 |            0.22 |     5.0x | works                                                   |
| `apps/pacetrainer-cdk/tsconfig.app.json`                     |         3.09 |            0.69 |     4.5x | works                                                   |
| `apps/pacetrainer-cdk/tsconfig.spec.json`                    |         0.72 |            0.16 |     4.5x | works                                                   |
| `apps/pacetrainer/tsconfig.app.json`                         |         1.27 |            0.23 |     5.5x | works                                                   |
| `apps/pacetrainer/tsconfig.spec.json`                        |         1.61 |            0.32 |     5.0x | works                                                   |
| `apps/portfolio-cdk/tsconfig.app.json`                       |         3.23 |            0.68 |     4.8x | works                                                   |
| `apps/portfolio-cdk/tsconfig.spec.json`                      |         3.26 |            0.71 |     4.6x | works                                                   |
| `apps/portfolio/tsconfig.app.json`                           |         1.32 |            0.24 |     5.5x | works                                                   |
| `apps/portfolio/tsconfig.spec.json`                          |         1.66 |            0.29 |     5.7x | works                                                   |
| `apps/rollapolla-analog/tsconfig.app.json`                   |         1.68 |            0.30 |     5.6x | works                                                   |
| `apps/rollapolla-analog/tsconfig.spec.json`                  |         2.41 |            0.44 |     5.5x | works                                                   |
| `apps/shader-examples-remote-cdk/tsconfig.app.json`          |         2.89 |            0.61 |     4.7x | works                                                   |
| `apps/shader-examples-remote-cdk/tsconfig.spec.json`         |         0.71 |            0.15 |     4.7x | works                                                   |
| `apps/shader-examples-remote/tsconfig.app.json`              |         1.23 |            0.21 |     5.9x | works                                                   |
| `apps/shader-examples-remote/tsconfig.spec.json`             |         1.05 |            0.21 |     5.0x | works                                                   |
| `apps/ws-thanos-test-app/tsconfig.app.json`                  |         1.31 |            0.24 |     5.5x | works                                                   |
| `libs/features/api/account/tsconfig.lib.json`                |         0.64 |            0.13 |     4.9x | works                                                   |
| `libs/features/api/auth/tsconfig.lib.json`                   |         0.91 |            0.16 |     5.7x | works                                                   |
| `libs/features/api/auth/tsconfig.spec.json`                  |         1.43 |            0.27 |     5.3x | works                                                   |
| `libs/features/bacteria-art/tsconfig.lib.json`               |         0.49 |            0.10 |     4.9x | works                                                   |
| `libs/features/bacteria-art/tsconfig.spec.json`              |         0.90 |            0.21 |     4.3x | works                                                   |
| `libs/features/bacteria-engine/tsconfig.lib.json`            |         1.97 |            0.25 |     7.9x | works                                                   |
| `libs/features/bacteria-engine/tsconfig.spec.json`           |         3.07 |            0.41 |     7.5x | breaks: uses the compiler API (passes under the hybrid) |
| `libs/features/bacteria-rendering/tsconfig.lib.json`         |         2.59 |            0.36 |     7.2x | works                                                   |
| `libs/features/bacteria-rendering/tsconfig.spec.json`        |         3.63 |            0.54 |     6.7x | works                                                   |
| `libs/features/bacteria-sound/tsconfig.lib.json`             |         1.80 |            0.28 |     6.4x | works                                                   |
| `libs/features/bacteria-sound/tsconfig.spec.json`            |         2.06 |            0.26 |     7.9x | works                                                   |
| `libs/features/fluid-sim/tsconfig.lib.json`                  |         0.60 |            0.10 |     6.0x | works                                                   |
| `libs/features/fluid-sim/tsconfig.spec.json`                 |         1.19 |            0.24 |     5.0x | works                                                   |
| `libs/features/lazy/bacteria-game/tsconfig.lib.json`         |         4.81 |            0.74 |     6.5x | works                                                   |
| `libs/features/lazy/bacteria-game/tsconfig.spec.json`        |         7.69 |            1.23 |     6.3x | breaks: uses the compiler API (passes under the hybrid) |
| `libs/features/lazy/bacteria-wars-admin/tsconfig.lib.json`   |         3.16 |            0.46 |     6.9x | works                                                   |
| `libs/features/lazy/bacteria-wars-admin/tsconfig.spec.json`  |         3.39 |            0.59 |     5.7x | works                                                   |
| `libs/features/lazy/fluid-sim/tsconfig.lib.json`             |         1.13 |            0.16 |     7.1x | works                                                   |
| `libs/features/lazy/fluid-sim/tsconfig.spec.json`            |         1.44 |            0.28 |     5.1x | works                                                   |
| `libs/features/lazy/fourier-analysis/tsconfig.lib.json`      |         1.42 |            0.25 |     5.7x | works                                                   |
| `libs/features/lazy/fourier-analysis/tsconfig.spec.json`     |         1.22 |            0.25 |     4.9x | works                                                   |
| `libs/features/lazy/gravity-rocks/tsconfig.lib.json`         |         1.22 |            0.20 |     6.1x | works                                                   |
| `libs/features/lazy/gravity-rocks/tsconfig.spec.json`        |         1.81 |            0.32 |     5.7x | works                                                   |
| `libs/features/lazy/neural-networks/tsconfig.lib.json`       |         1.29 |            0.24 |     5.4x | works                                                   |
| `libs/features/lazy/neural-networks/tsconfig.spec.json`      |         0.99 |            0.20 |     4.9x | works                                                   |
| `libs/features/lazy/poisson/tsconfig.lib.json`               |         1.16 |            0.17 |     6.8x | works                                                   |
| `libs/features/lazy/poisson/tsconfig.spec.json`              |         0.86 |            0.18 |     4.8x | works                                                   |
| `libs/features/lazy/reaction-diffusion/tsconfig.lib.json`    |         1.34 |            0.20 |     6.7x | works                                                   |
| `libs/features/lazy/reaction-diffusion/tsconfig.spec.json`   |         1.41 |            0.25 |     5.6x | works                                                   |
| `libs/features/lazy/shader-examples/tsconfig.lib.json`       |         1.29 |            0.23 |     5.6x | works                                                   |
| `libs/features/lazy/shader-examples/tsconfig.spec.json`      |         1.50 |            0.28 |     5.4x | works                                                   |
| `libs/features/lazy/some-gpu-calculation/tsconfig.lib.json`  |         1.23 |            0.20 |     6.1x | works                                                   |
| `libs/features/lazy/some-gpu-calculation/tsconfig.spec.json` |         1.05 |            0.23 |     4.6x | works                                                   |
| `libs/features/lazy/tensorflow-examples/tsconfig.lib.json`   |         2.04 |            0.35 |     5.8x | breaks: `crossOrigin = ''`                              |
| `libs/features/lazy/tensorflow-examples/tsconfig.spec.json`  |         1.89 |            0.37 |     5.1x | breaks: `crossOrigin = ''`                              |
| `libs/features/lazy/wasm-test/tsconfig.lib.json`             |         1.11 |            0.21 |     5.3x | works                                                   |
| `libs/features/lazy/wasm-test/tsconfig.spec.json`            |         1.21 |            0.23 |     5.3x | works                                                   |
| `libs/features/lazy/web-gl/tsconfig.lib.json`                |         1.48 |            0.26 |     5.7x | works                                                   |
| `libs/features/lazy/web-gl/tsconfig.spec.json`               |         1.06 |            0.18 |     5.9x | works                                                   |
| `libs/features/reaction-diffusion-kernels/tsconfig.lib.json` |         0.66 |            0.14 |     4.7x | works                                                   |
| `libs/fib-wasm-api/tsconfig.lib.json`                        |         0.68 |            0.13 |     5.2x | works                                                   |
| `libs/fib-wasm-api/tsconfig.spec.json`                       |         0.91 |            0.18 |     5.1x | works                                                   |
| `libs/infra/firebase-domain-cdk/tsconfig.lib.json`           |         2.85 |            0.66 |     4.3x | works                                                   |
| `libs/infra/firebase-domain-cdk/tsconfig.spec.json`          |         3.48 |            0.78 |     4.5x | works                                                   |
| `libs/public/nx-aws-cdk-v2/tsconfig.lib.json`                |         0.75 |            0.15 |     5.0x | works                                                   |
| `libs/public/nx-aws-cdk-v2/tsconfig.spec.json`               |         1.16 |            0.23 |     5.0x | breaks: uses the compiler API (passes under the hybrid) |
| `libs/public/spa-cdk-stack/tsconfig.lib.json`                |         3.24 |            0.66 |     4.9x | works                                                   |
| `libs/public/spa-cdk-stack/tsconfig.spec.json`               |         3.62 |            0.73 |     5.0x | breaks: uses the compiler API (passes under the hybrid) |
| `libs/public/ws-loading-wave/tsconfig.lib.json`              |         1.35 |            0.25 |     5.4x | works                                                   |
| `libs/public/ws-loading-wave/tsconfig.spec.json`             |         1.41 |            0.27 |     5.2x | works                                                   |
| `libs/public/ws-thanos/tsconfig.lib.json`                    |         1.63 |            0.34 |     4.8x | works                                                   |
| `libs/public/ws-thanos/tsconfig.spec.json`                   |         1.77 |            0.31 |     5.7x | works                                                   |
| `libs/shared/analytics/tsconfig.lib.json`                    |         0.99 |            0.15 |     6.6x | works                                                   |
| `libs/shared/analytics/tsconfig.spec.json`                   |         1.45 |            0.26 |     5.6x | works                                                   |
| `libs/shared/data-access/tsconfig.lib.json`                  |         0.68 |            0.14 |     4.9x | works                                                   |
| `libs/shared/data-access/tsconfig.spec.json`                 |         1.37 |            0.21 |     6.5x | works                                                   |
| `libs/shared/e2e-server/tsconfig.lib.json`                   |         0.66 |            0.16 |     4.1x | works                                                   |
| `libs/shared/e2e-server/tsconfig.spec.json`                  |         1.13 |            0.22 |     5.1x | works                                                   |
| `libs/shared/error-reports/tsconfig.lib.json`                |         1.09 |            0.19 |     5.7x | works                                                   |
| `libs/shared/error-reports/tsconfig.spec.json`               |         1.35 |            0.25 |     5.4x | works                                                   |
| `libs/shared/firebase-emulator/tsconfig.lib.json`            |         0.59 |            0.11 |     5.4x | works                                                   |
| `libs/shared/firebase-emulator/tsconfig.spec.json`           |         0.66 |            0.13 |     5.1x | works                                                   |
| `libs/shared/headline-animation/tsconfig.lib.json`           |         0.57 |            0.12 |     4.8x | works                                                   |
| `libs/shared/headline-animation/tsconfig.spec.json`          |         0.89 |            0.20 |     4.5x | works                                                   |
| `libs/shared/legal/tsconfig.lib.json`                        |         0.63 |            0.13 |     4.8x | works                                                   |
| `libs/shared/legal/tsconfig.spec.json`                       |         1.07 |            0.20 |     5.3x | works                                                   |
| `libs/shared/theme/tsconfig.lib.json`                        |         0.66 |            0.12 |     5.5x | works                                                   |
| `libs/shared/theme/tsconfig.spec.json`                       |         1.04 |            0.21 |     5.0x | works                                                   |
| `libs/shared/ws-gl/tsconfig.lib.json`                        |         0.80 |            0.14 |     5.7x | works                                                   |
| `libs/shared/ws-gl/tsconfig.spec.json`                       |         0.79 |            0.18 |     4.4x | works                                                   |
| `libs/test-helper/tsconfig.lib.json`                         |         0.75 |            0.15 |     5.0x | works                                                   |
| `libs/test-helper/tsconfig.spec.json`                        |         0.78 |            0.18 |     4.3x | works                                                   |
| `libs/ui-kit/tsconfig.lib.json`                              |         1.20 |            0.20 |     6.0x | works                                                   |
| `libs/ui-kit/tsconfig.spec.json`                             |         1.42 |            0.30 |     4.7x | works                                                   |
| `libs/utils/browser-storage/tsconfig.lib.json`               |         0.71 |            0.15 |     4.7x | works                                                   |
| `libs/utils/browser-storage/tsconfig.spec.json`              |         1.06 |            0.20 |     5.3x | works                                                   |
| `libs/utils/decorators/tsconfig.lib.json`                    |         0.49 |            0.11 |     4.5x | works                                                   |
| `libs/utils/decorators/tsconfig.spec.json`                   |         0.74 |            0.18 |     4.1x | works                                                   |
| `libs/utils/gpu-calc/tsconfig.lib.json`                      |         0.60 |            0.15 |     4.0x | works                                                   |
| `libs/utils/gpu-calc/tsconfig.spec.json`                     |         1.14 |            0.19 |     6.0x | works                                                   |
| `libs/utils/i18n/tsconfig.lib.json`                          |         0.59 |            0.16 |     3.7x | works                                                   |
| `libs/utils/i18n/tsconfig.spec.json`                         |         1.01 |            0.18 |     5.6x | works                                                   |
| `libs/utils/json/tsconfig.lib.json`                          |         0.65 |            0.14 |     4.6x | works                                                   |
| `libs/utils/json/tsconfig.spec.json`                         |         0.85 |            0.16 |     5.3x | works                                                   |
| `libs/utils/math/tsconfig.lib.json`                          |         0.68 |            0.14 |     4.9x | works                                                   |
| `libs/utils/math/tsconfig.spec.json`                         |         0.83 |            0.16 |     5.2x | works                                                   |
| `libs/utils/measure-fps/tsconfig.lib.json`                   |         0.69 |            0.14 |     4.9x | works                                                   |
| `libs/utils/measure-fps/tsconfig.spec.json`                  |         1.13 |            0.20 |     5.6x | works                                                   |
| `libs/utils/operators/tsconfig.lib.json`                     |         0.61 |            0.13 |     4.7x | works                                                   |
| `libs/utils/operators/tsconfig.spec.json`                    |         0.89 |            0.18 |     4.9x | works                                                   |
| `libs/utils/p5-translations/tsconfig.lib.json`               |         0.69 |            0.13 |     5.3x | works                                                   |
| `libs/utils/p5-translations/tsconfig.spec.json`              |         0.80 |            0.18 |     4.4x | works                                                   |
| `libs/utils/stale-bundle/tsconfig.lib.json`                  |         0.70 |            0.15 |     4.7x | works                                                   |
| `libs/utils/stale-bundle/tsconfig.spec.json`                 |         0.88 |            0.18 |     4.9x | works                                                   |
| `libs/utils/time/tsconfig.lib.json`                          |         0.59 |            0.13 |     4.5x | works                                                   |
| `libs/utils/time/tsconfig.spec.json`                         |         0.82 |            0.18 |     4.6x | works                                                   |
| `libs/utils/version/tsconfig.lib.json`                       |         0.40 |            0.09 |     4.4x | works                                                   |
| `libs/utils/version/tsconfig.spec.json`                      |         0.89 |            0.18 |     4.9x | works                                                   |
| `tools/deploy/tsconfig.spec.json`                            |         1.34 |            0.28 |     4.8x | works                                                   |
| `tools/relay/tsconfig.spec.json`                             |         2.57 |            0.39 |     6.6x | works                                                   |
| `tools/tsconfig.tools.json`                                  |         5.07 |            0.75 |     6.8x | works                                                   |

</details>
