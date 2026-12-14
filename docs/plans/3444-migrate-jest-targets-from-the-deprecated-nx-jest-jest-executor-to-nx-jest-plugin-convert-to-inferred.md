# Plan #3444: migrate the Jest targets from `@nx/jest:jest` to `@nx/jest/plugin`

Spec: [docs/specs/3444-migrate-jest-targets-from-the-deprecated-nx-jest-jest-executor-to-nx-jest-plugin-convert-to-inferred.md](../specs/3444-migrate-jest-targets-from-the-deprecated-nx-jest-jest-executor-to-nx-jest-plugin-convert-to-inferred.md)

One PR, branch `3444-jest-inferred-targets`, off `main`. Before each commit run `npx nx format:write` and `npx nx affected -t lint,lint-templates`. Long Nx runs go to the background with output in a scratch file.

## 0. Baseline snapshot (before any change, not committed)

- On `main`, a scratch script dumps `nx show project <p> --json` for every project's `test` target (and `nx-aws-cdk-v2-e2e`'s `e2e`/`e2e-ci`) without `metadata`. It also records `nx show projects --with-target test`/`e2e` and `nx show projects --affected --files=<f>` for three sample files: a lib source, a spec and `jest.preset.cjs`.

## 1. Guard test first

- Files: `tools/ci/jest-inferred.test.mjs` (spec D6), using `tools/ci/workspace-projects.mjs` where it fits; `tools/project.json` gets `{workspaceRoot}/**/jest.config.*` in its `test` inputs (the `project.json` and `nx.json` files are already covered by `**/*.json`).
- The test fails on `main` (60 `@nx/jest:jest` targets, no plugin registration).
- Committed together with task 2, since a failing test would fail the commit's checks.

## 2. Migrate `nx.json` and the 60 targets

- `nx.json`: the two `@nx/jest/plugin` registrations (D3), `targetDefaults["test"]` as an array with the plugin entry (D4), and the `@nx/jest:jest` block deleted.
- `project.json` files: a one-off scratch script applies the D2 table to every `@nx/jest:jest` target, keeping key order and touching nothing else. `nx-aws-cdk-v2-e2e`'s `e2e` gets its inputs and outputs written out (D4).
- Check: the guard test passes; diffing the snapshot against step 0 shows only `executor`/`options` changes of the expected kind (acceptance 2–4, 7); `git diff --stat` touches only the 60 `project.json` files, `nx.json`, `tools/project.json` and the new test.
- Commit: `chore(nx): infer the Jest targets with @nx/jest/plugin`

## 3. Run the tests

- `npx nx run-many -t test -c ci --skip-nx-cache` (background) and `npx nx e2e nx-aws-cdk-v2-e2e`: all pass, and `coverage/` holds the reports (acceptance 5).
- Cache check: rerun one project (hit), edit a spec and rerun (miss), revert; the same for `jest.preset.cjs` (acceptance 6).
- `npx nx test tools` (acceptance 8).

## 4. Docs

- `CLAUDE.md`, Testing: one bullet saying the Jest targets are inferred by `@nx/jest/plugin`, that their defaults live in the plugin entry of `targetDefaults["test"]`, that a project's `project.json` adds only inputs, `dependsOn` or Jest flags (no `executor`) as the guard test checks, and how to run a single spec (`--testPathPatterns`, D8).
- Commit: `docs(nx): Jest targets come from @nx/jest/plugin`. The scope `nx` is valid.

## 5. PR, review, test, merge

- PR against `main` with `Closes #3444`, the spec, the plan, the release impact and the acceptance results.
- Review by a fresh subagent against the spec, fixes, review posted on the PR, `merge` request once CI is green.
