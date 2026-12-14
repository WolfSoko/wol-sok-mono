# Spec #3444: migrate the Jest targets from `@nx/jest:jest` to `@nx/jest/plugin`

Issue: [#3444](https://github.com/WolfSoko/wol-sok-mono/issues/3444)

## Goal

Every Jest target is inferred by `@nx/jest/plugin`. No `"@nx/jest:jest"` is left in any `project.json` or in `nx.json`, so the Nx 24 update ([#3296](https://github.com/WolfSoko/wol-sok-mono/pull/3296)) no longer fails with "Unable to resolve @nx/jest:jest". Each target keeps its inputs, outputs, `dependsOn`, cache setting and `ci` configuration, so CI runs the same tests, picks the same affected projects and keeps correct cache hits.

## State on `main` (Nx 23.3.3)

- 60 targets use the executor: 59 `test` targets and the `e2e` target of `nx-aws-cdk-v2-e2e` (its `e2e-ci` is an `nx:noop` that depends on it).
- `targetDefaults["@nx/jest:jest"]` holds the inputs (`default`, `^production`, `jest.preset.cjs`, the root `jest.config.ts`, `.codecov.yml`), the output `{workspaceRoot}/coverage/{projectRoot}`, `cache: true`, `passWithNoTests: true` and the configuration `ci` (`ci: true`, `codeCoverage: true`). `targetDefaults["test"]` repeats the inputs, the output and `cache`, with `ci: { codeCoverage: true }`.
- Nx applies the executor key ahead of the target-name key, so the Jest targets resolve from `@nx/jest:jest`. Every other `test` target resolves from `test`: the run-commands targets of `tools`, `oxlint-workspace-rules` and `federation-shared-singletons`, and the Analog Vitest targets of `pacetrainer` and `rollapolla-analog`. The `@nx/vitest:test` targets resolve from their own executor key.
- `@nx/jest/plugin` is not registered. The `jest.config.*` files without a Jest target are the root `jest.config.ts`, which calls `getJestProjectsAsync()` (the plugin skips it), and `apps/bacteria-game-remote/rules-test/jest.config.*`, which has no `project.json` beside it (the plugin skips it too; `test-emulator` runs it).

## Non-goals

- The `test-emulator` run-commands targets and every Vitest target: they keep their configuration as it resolves today.
- The Nx 24 update itself (#3296).
- New inputs for the Jest targets, such as the plugin's inferred `externalDependencies`. The inputs stay exactly as they are, and a change to them gets its own issue.
- Per-file CI splitting (`ciTargetName` atomisation).

## Decisions

### D1: Migrate on Nx 23 now, ahead of #3296

Nx 24's migration `remove-deprecated-executors` would convert the targets during the update, but it leaves the targets with options it does not support on the removed executor. It would also mix this config change with a major version bump in one PR, where a failing test could come from either. Migrating on Nx 23.3.3, a known-good version, lets this PR be checked on its own (same targets before and after), and the Nx 24 PR then has no Jest targets left to convert.

### D2: Edit the files by hand, using the generator as the reference

`nx g @nx/jest:convert-to-inferred` was run on a scratch branch. Its result is not fit to commit:

- It reorders unrelated keys in the `project.json` files (`defaultConfiguration`, `continuous`, `dependsOn` of `build`, `serve` and other targets).
- It writes `passWithNoTests: true` into all 59 targets and turns the `"..."` spread in `tools-deploy:test` into a hard-coded copy of the inputs.
- It registers the plugin with an `include` list of 58 project paths, so a new Jest project would get no `test` target.
- Its `targetDefaults` entry for the plugin carries only `ci: true`: the `ci` configuration loses `coverage`, since the remaining `codeCoverage` means nothing to the Jest CLI. CI would then stop writing coverage for Codecov.

The PR applies what the generator does to each target (`updateOptions` in `@nx/jest`'s `convert-to-inferred.js`) with a one-off script, not committed, and fixes `nx.json` by hand:

| Before                                                       | After                                                           |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| `executor: "@nx/jest:jest"`                                  | removed: the plugin infers `jest` (run in the project root)     |
| `options.jestConfig`                                         | removed: the plugin finds the project's `jest.config.*`         |
| `options.tsConfig`                                           | removed: deprecated and unused by the executor                  |
| `options.codeCoverage`                                       | `options.coverage` (the Jest CLI flag)                          |
| `options.passWithNoTests: true`                              | removed: it comes from `targetDefaults` (D4)                    |
| `options.passWithNoTests: false`                             | kept                                                            |
| `outputs` equal to `{workspaceRoot}/coverage/<project root>` | removed: it comes from `targetDefaults`                         |
| `inputs`, `dependsOn`                                        | kept as they are, the `"..."` spread of `tools-deploy` included |
| a target left with nothing                                   | removed: the target is fully inferred                           |

### D3: Two plugin registrations, no `include` list

```json
{ "plugin": "@nx/jest/plugin", "options": { "targetName": "test" }, "exclude": ["apps/nx-aws-cdk-v2-e2e/**/*"] },
{ "plugin": "@nx/jest/plugin", "options": { "targetName": "e2e" }, "include": ["apps/nx-aws-cdk-v2-e2e/**/*"] }
```

The first registration infers `test` for every project with a `jest.config.*` beside its `project.json`, including any new one. The second gives the plugin E2E project its `e2e` target, which `e2e-ci` depends on and CLAUDE.md names. No project has both a `jest.config.*` and a Vitest config, so the `test` targets of `@nx/jest/plugin` and `@nx/vitest` never meet in one project.

### D4: `targetDefaults["test"]` becomes an array, with an entry for the plugin's targets

Nx 23 accepts an array of entries under a `targetDefaults` key, each with an optional `filter` (`plugin`, `projects`, `executor`), merged in order with later entries winning. Plugin results sit below `targetDefaults` and `project.json` sits above it. An inferred target matches `filter.plugin` as long as its `project.json` entry sets no executor or command.

```json
"test": [
  {
    "inputs": ["default", "^production", "{workspaceRoot}/jest.preset.cjs", "{workspaceRoot}/jest.config.ts", "{workspaceRoot}/.codecov.yml"],
    "outputs": ["{workspaceRoot}/coverage/{projectRoot}"],
    "cache": true,
    "configurations": { "ci": { "codeCoverage": true } }
  },
  {
    "filter": { "plugin": "@nx/jest/plugin" },
    "options": { "passWithNoTests": true },
    "configurations": { "ci": { "ci": true, "coverage": true } }
  }
]
```

- The first entry is today's `test` block unchanged, so every non-Jest `test` target resolves as before.
- The second entry carries over what `@nx/jest:jest` added: `passWithNoTests`, and the `ci` configuration under the Jest CLI's flag names.
- The baseline's `codeCoverage: true` also reaches the Jest targets, as `--codeCoverage=true`, which the Jest CLI ignores. No filter can exclude the Jest targets from the baseline without changing the non-Jest targets (out of scope), so this harmless flag stays. Coverage is switched on by `coverage`.
- The `targetDefaults["@nx/jest:jest"]` block is deleted.
- `e2e` has no `targetDefaults` entry, so `nx-aws-cdk-v2-e2e`'s `project.json` names its inputs, outputs and options itself, with the values it resolves to today.

### D5: The inputs stay as they are

The plugin infers its own inputs (`default`, `^production`, the preset, the setup files and `externalDependencies` such as `jest` and `ts-jest`). The `targetDefaults` inputs replace them, so every Jest target keeps the inputs it has today and the cache keys don't change in kind. Adding `externalDependencies` would be a separate change to the cache (see Non-goals).

### D6: A guard test

`tools/ci/jest-inferred.test.mjs` (run by `tools:test`) fails when any `project.json` or `nx.json` names `@nx/jest:jest`, when a project with a `jest.config.*` beside its `project.json` sets an `executor` or `command` on its `test` target (it would no longer be the plugin's target, and D4's defaults would stop reaching it), or when the two plugin registrations of D3 are missing. Its `tools:test` inputs already cover every `project.json` and `nx.json` through `tools/project.json`, or the PR adds them.

### D7: Generator defaults stay

`nx.json`'s `unitTestRunner: "jest"` for `@nx/angular:application` and `@nx/angular:library` stays. With `@nx/jest/plugin` registered, Nx's generators add no explicit `test` target, so a new project gets its target from the plugin.

### D8: Running a single spec

`nx test <project> --testFile=…` was an executor option and goes away. Jest's own flags pass straight through: `npx nx test <project> --testPathPatterns=<regex>` (Jest 30) or a path as a positional argument. CLAUDE.md's Testing section says so.

## Release impact

- `nx.json`'s `plugins` change makes Nx count every project as affected, and `tools/ci/release-affected.mjs` keeps Nx's verdict for `nx.json` (`keepsNxVerdict`). The changed `project.json` files are `production` inputs as well.
- So the release after the merge redeploys every deployable app (Firebase Hosting, CDK stacks, functions, Android) with unchanged code, and runs the version job on every published package.
- The commit is a `chore(nx)`, so `nx release version` (conventional commits) bumps no published package and the npm leg publishes nothing.
- This is wanted, or at least unavoidable: the plugin can only be registered in `nx.json`. #3296 changes `package.json`, the lockfile and `nx.json` too, so it redeploys every app as well. Bundling both into one PR would save one release but lose D1's separate check.

## Acceptance

1. `grep -r '"@nx/jest:jest"' --include=project.json --include=nx.json .` (outside `node_modules`) finds nothing.
2. For every Jest target, `nx show project <name> --json` gives the same `inputs`, `outputs`, `dependsOn` and `cache` as before, and an equivalent `ci` configuration (`ci`, and `coverage` where `codeCoverage` was set). This is compared across all 60 targets, which include custom inputs (`bacteria-wars-functions`, `feat-shared-bacteria-engine`, `tools-deploy`) and `dependsOn: ["generate-version"]` (`angular-examples`).
3. Every non-Jest `test` target (the Vitest and run-commands ones) resolves exactly as before.
4. `nx show projects --with-target test` (and `--with-target e2e`) lists the same projects as before.
5. `npx nx run-many -t test -c ci` runs the same projects and passes, and writes coverage under `coverage/`. `npx nx e2e nx-aws-cdk-v2-e2e` passes.
6. A second run hits the cache, and editing an input file (a spec, and `jest.preset.cjs`) makes the task miss it.
7. `nx show projects --affected --files=<file>` picks the same projects before and after, for a lib source file, a spec file and `jest.preset.cjs`.
8. `npx nx test tools` passes, including the new guard test.

## Open questions

None.
