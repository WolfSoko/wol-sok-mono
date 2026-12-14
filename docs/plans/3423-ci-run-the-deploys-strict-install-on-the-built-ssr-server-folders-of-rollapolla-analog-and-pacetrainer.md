# Plan #3423: CI runs the deploy's strict install on the built SSR server folders

Spec: `docs/specs/3423-ci-run-the-deploys-strict-install-on-the-built-ssr-server-folders-of-rollapolla-analog-and-pacetrainer.md`.
One PR, branch `3423-ci-strict-function-install`, `Closes #3423`.

Before every commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`
(commit hook and long nx runs in the background, see L634).

## 1. Spec and plan

- Files: the spec, this plan.
- Commit: `docs(tools-deploy): spec and plan for the function install check (#3423)`.

## 2. Read the predeploy jobs (test first)

- New `tools/deploy/function-predeploy.ts`: `functionPredeploys(config)`
  returns `{ source, commands }` for every `functions` entry (object or
  array) that has a `predeploy`; `runsNpmInstall(command)` (moved to
  `npm-install-command.ts` in review: only the guard uses it, and the
  check's own files are inputs of the apps' targets).
- New `tools/deploy/function-predeploy.spec.ts`: object and array
  `functions`, entries without `predeploy` skipped, commands kept verbatim
  and in order, the two real app configs read as their predeploy lists.
- Commit: `feat(tools-deploy): read the function predeploy jobs of a Firebase config (#3423)`.

## 3. Run them on a copy (test first)

- New `tools/deploy/function-install-check.ts`: `checkFunctionInstall(configPath, { workspace, log })`
  copies each job's `source` without `node_modules` into `mkdtemp`, runs
  each command with `sh -c` (cwd workspace, `RESOURCE_DIR`, `PROJECT_DIR`,
  task env inherited), stops at the first failure, removes the copy in
  `finally`, returns `{ ok }` or the failed command, config and exit code.
- New `tools/deploy/check-function-install.ts`: CLI, usage exit code 2,
  exit with the failed command's code.
- New `tools/deploy/function-install-check.spec.ts` with a fixture config
  under `tools/deploy/fixtures/` (a `source` folder holding a
  `package.json` and a `node_modules/` marker): `RESOURCE_DIR` is a copy
  that has `package.json` but no `node_modules`; the source stays
  unchanged; a failing command (`exit 3`) reports its command and code and
  skips later commands; the temp folder is gone afterwards; a config
  without functions passes with nothing run.
- Commit: `feat(tools-deploy): run a function config's predeploy on a copy of its source (#3423)`.

## 4. Targets, guard spec, CI

- `apps/rollapolla-analog/project.json`, `apps/pacetrainer/project.json`:
  `check-function-install` (cached, `dependsOn: ["build"]`, inputs
  `production`, `^production`, `{workspaceRoot}/firebase.<app>.json`, the
  three `tools/deploy/` files).
- New `tools/deploy/function-install-targets.spec.ts`: every project whose
  `deploy` passes a root Firebase config with an `npm install` predeploy
  has the target on that config, depending on `build`, or is in
  `EXEMPT` with a reason (`bacteria-wars-functions`: out of #3423's scope,
  decided at the draft's approval).
- `.github/workflows/ci-cd.yml` (`nx affected -t` list) and
  `.nx/ci-config.yaml` (`stop-after`): add `check-function-install`.
- `CLAUDE.md`: predeploy bullet under Cloud Functions names the check.
- Tests: `npx nx test tools-deploy`, `npx nx test tools`,
  `node --test tools/ci/target-inputs.test.mjs`.
- Commit: `feat(tools-deploy): check the SSR functions' strict install in CI (#3423)`.

## 5. Verify by hand (no commit)

- `npx nx run rollapolla-analog:check-function-install`,
  `npx nx run pacetrainer:check-function-install`: green; `dist/apps/<app>/analog/server`
  has no new `node_modules`/`package-lock.json`.
- Put `@analogjs/content` 2.9.8 and `marked` 18 into a built server
  `package.json`, rerun with `--skip-nx-cache`: fails with `ERESOLVE`.
- Results go into the PR description.
