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

In #3514 the game's e2e suites ran for up to 11 minutes each, although the change could not reach them. The reason came out while building this: Nx mixes the inputs of a task's servers into its cache key, and our server targets declared none, so every file counted, unit specs of the libs included. D5 fixes that in both modes. With it, the e2e part of the saving in #3514 (30 of the 33 min) no longer depends on the mode.

**Checks lost.** For each of the 438 tasks CI can run, the files its dependencies read were compared with the files that select the task itself (`nx affected --explain` over all tracked files):

- **`angular-examples`:** 15 tasks depend on `generate-version`, but do not read `tools/version-handling/`. A change there would no longer build the app. This is the one real gap.
- **`federation-shared-singletons:test`** reads the apps through their build output, which it declares (`dependentTasksOutputFiles`), so it is selected.
- **`e2e-ci`,** the target CI names, was selected for fewer files than the spec tasks behind it: every test-only file of the libs, through the servers (D5), and the root Firebase configs of two emulators (D5), a real gap in both modes. `nx-aws-cdk-v2-e2e:e2e-ci` missed two root Jest files of its `e2e`.
- No other task has such a gap. The check on the `main` of step 1 left `e2e-ci` out; the test of D3 found it.

**The guards named in the issue** run in both modes: `tools:test` and `tools-deploy:test` for `apps/pacetrainer/project.json` and `firebase.pacetrainer.json`, `tools:test` for `deploy.yml` and `tools/nx/typecheck-specs.mjs`. The two emulator suites without a cache run for their rules, their specs and `shared-firebase-emulator`.

For a cached task the switch loses nothing the cache did not already skip: the same inputs that select a task make up its cache key.

## Decisions

### D1: switch to the task selection

`affected.legacy` is set to `false`, not removed, so the mode stays a visible choice. `affected-mode.test.mjs` then expects `false` and gives the new reason.

### D2: the app's builds read `tools/version-handling/`

The named input `cdk-deployed-version` of `nx.json`, which only `angular-examples`' build targets and `generate-version` take, also holds `{workspaceRoot}/tools/version-handling/**/*`. The generated file itself is no input: it changes with every release and would empty the cache of all its consumers each time. The tests, lint and e2e tasks do not need it, since a broken file fails the build.

### D3: a test finds new gaps

`tools/ci/affected-gaps.test.mjs` repeats the comparison above for CI's targets and fails on a task whose dependency reads a file that neither selects the task nor is declared as a dependency's output, except for the version files of D2. It reuses the input reading of `release-affected.mjs`. It takes about 12 seconds and runs on every CI run as a step outside Nx, since an import or a Playwright config can change which tasks depend on each other and neither is an input of `tools:test`.

### D4: comments and docs

The places that explain a guard through the legacy mode now name the real condition: a changed file matching an input of the task selects it. This holds in both modes.

### D5: the e2e servers declare their inputs

Every server an e2e task waits for takes `["production", "^production"]`, the emulators their config. The e2e tasks then keep their cache on a spec-only change. The root Firebase config of an emulator becomes an input of the app's `e2e-ci`, and `nx-aws-cdk-v2-e2e:e2e-ci` gets the inputs of its `e2e`.

### D6: undeclared reads are searched for once

The gap test cannot see them. A one-time script collected every path in code and target options that leads outside its project and compared it with the inputs of the task reading it: 65 candidates, of which 10 pairs of task and file were real and are now declared. Kept undeclared on purpose: the check scripts the production builds run from `tools/`, which would redeploy the apps on every change.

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
- **The way back** is `affected.legacy: true` in `nx.json` and the same value in `affected-mode.test.mjs`, which else fails.

## Open questions

None.
