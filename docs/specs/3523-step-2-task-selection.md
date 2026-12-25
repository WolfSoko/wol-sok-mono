# Spec #3523, step 2: CI picks tasks by their inputs

Issue: [#3523](https://github.com/WolfSoko/wol-sok-mono/issues/3523). Step 1 (Nx 24.1.1 with `affected.legacy: true`) shipped in 74.234.8, see its [spec](3523-update-to-nx-24-and-choose-the-affected-mode-on-purpose-legacy-or-task-selection.md).

## Goal

`nx affected` in CI runs the tasks a change can reach, no longer every task of each affected project. No check that could fail because of the change is lost, and a test keeps it so.

## Non-goals

- Changing what a release deploys. `release-affected.mjs` sets the mode of each of its calls itself.
- Caching the two uncached emulator suites, or narrowing inputs any further.

## Measured (Nx 24.1.1, `main` at `bc99b46`, 2026-12-25)

**Tasks picked** for the last 24 commits on `main` that are no release, with CI's targets: 2182 in the legacy mode, 1937 in the task selection (11% fewer). The task selection never picks a task the legacy mode does not. Two commits make most of the difference:

| Change                          | Legacy | Task selection |
| ------------------------------- | ------ | -------------- |
| #3514, one spec of the game lib | 42     | 7              |
| #3498, the Android app          | 175    | 3              |

**Work done.** A task the legacy mode adds is not always answered from the cache. From the CI logs of the two PRs:

| PR    | Tasks that missed the cache | Of these, kept by the task selection |
| ----- | --------------------------- | ------------------------------------ |
| #3514 | 22, 33.4 min of work        | 7, 2.5 min                           |
| #3498 | 47, 7.6 min of work         | 2, under 0.1 min                     |

In #3514 the game's e2e suites ran for up to 11 minutes each, although nothing they read had changed. A likely reason is the release commit, which CI skips: it changes `version.json`, an input of the apps, so no run has filled the cache for that state.

**Checks lost.** For each of the 438 tasks CI can run, the files its dependencies read were compared with the files that select the task itself (`nx affected --explain` over all tracked files):

- **`angular-examples`:** 15 tasks depend on `generate-version`, but do not read `tools/version-handling/`. A change there would no longer build the app. This is the one real gap.
- **`federation-shared-singletons:test`** reads the apps through their build output, which it declares (`dependentTasksOutputFiles`), so it is selected.
- No other task has such a gap.

**The guards named in the issue** run in both modes: `tools:test` and `tools-deploy:test` for `apps/pacetrainer/project.json` and `firebase.pacetrainer.json`, `tools:test` for `deploy.yml` and `tools/nx/typecheck-specs.mjs`. The two emulator suites without a cache run for their rules, their specs and `shared-firebase-emulator`.

For a cached task the switch loses nothing the cache did not already skip: the same inputs that select a task make up its cache key.

## Decisions

### D1: switch to the task selection

`affected.legacy` is set to `false`, not removed, so the mode stays a visible choice. `affected-mode.test.mjs` then expects `false` and gives the new reason.

### D2: the app's builds read `tools/version-handling/`

`angular-examples`' `esbuild`, `build-federation`, `build-federation-dev` and `build` take `{workspaceRoot}/tools/version-handling/**/*` as an input. The generated file itself is no input: it changes with every release and would empty the cache of all its consumers each time. The tests, lint and e2e tasks do not need it, since a broken file fails the build.

### D3: a test finds new gaps

`tools/ci/affected-gaps.test.mjs` repeats the comparison above for CI's targets and fails on a task whose dependency reads a file that neither selects the task nor is declared as a dependency's output, unless a list in the test names the pair with its reason (the `angular-examples` tasks of D2). It reuses the input reading of `release-affected.mjs`. It takes a few seconds, and every `project.json` and `nx.json` are inputs of `tools:test`.

### D4: comments and docs

The places that explain a guard through the legacy mode now name the real condition: a changed file matching an input of the task selects it. This holds in both modes.

## Acceptance

1. `nx.json` holds `affected.legacy: false`, and its test fails on `true` or without the entry.
2. A change to `tools/version-handling/write-version-tag.ts` selects `angular-examples:build`.
3. The test of D3 fails when the input of D2 is taken out again.
4. The guards above are selected, shown with measured output in the PR.
5. `release-affected.mjs` selects the same projects before and after, for the inputs of step 1's table.
6. CI is green. This PR changes `nx.json`, so its run holds every task.
7. After the merge, the next small PR's run is compared with the legacy selection and reported on the issue.

## Risks

- **An input missing from a target** now means the task does not run, where the legacy mode ran it on a cache miss. D3 covers inputs a dependency declares, not a file nobody declares. The three guards CI runs outside Nx stay.
- **The way back** is one line: `affected.legacy: true`.

## Open questions

None.
