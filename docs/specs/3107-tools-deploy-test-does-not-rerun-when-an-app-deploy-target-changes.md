# #3107 tools-deploy:test does not rerun when an app deploy target changes

Found while building #3034: `tools/deploy/deploy-targets.spec.ts` (project `tools-deploy`) reads `apps/<app>/project.json` and the root `firebase.<app>.json` files to hold every Hosting deploy to the one-retry helper (#3034) and the post-deploy live check (#3073), and the Android deploy to the helper (#3363). A PR that changes only an app's `project.json` makes only that app affected, never `tools-deploy`, so `nx affected` does not run the spec and a broken deploy target passes CI. The same holds for a changed or new root `firebase.<app>.json`.

## Goal

A change to an app's `project.json` or to a root `firebase.<app>.json` makes `tools-deploy` affected, so CI runs the spec, and its cache key covers every file the spec reads.

## Non-goals

- No change to any deploy target, Firebase config, workflow leg or to what a release deploys.
- No change to what the spec asserts about the deploys.
- The rationale of the existing uncached guard steps in `ci-cd.yml` (filed as a follow-up to the manager, request 2587).

## Decisions

- **Option 3 of the issue: name the files the spec reads as inputs of `tools-deploy:test`.** `tools/deploy/project.json` gives the target `inputs: ["...", "{workspaceRoot}/apps/*/project.json", "{workspaceRoot}/firebase.*.json"]`. The `"..."` keeps the `@nx/jest:jest` target defaults' inputs (`default`, `^production`, the Jest preset and config, `.codecov.yml`); `nx show project tools-deploy` lists them followed by the two globs.
- **Why this works: Nx marks a project affected through its `{workspaceRoot}` target inputs.** Measured on Nx 23.3.3 in its default (legacy, project-based) affected mode, on a throwaway commit holding these inputs: with only `apps/pacetrainer/project.json` changed, `nx show projects --affected` lists `tools-deploy`; with only `firebase.pacetrainer.json` changed, it lists `wolsok`, `pacetrainer`, `tools` and `tools-deploy`. Without the inputs `tools-deploy` is missing (the bug). The first draft of this spec assumed the opposite and moved the check into an uncached CI step; the manager chose this way once the measurement showed it (request 2586). JSON holds no comments, so the reliance on that mode is stated in the comment of the spec's input check and in the PR.
- **Globs, not literal names.** A new Hosting app's `project.json` and its `firebase.<app>.json` are covered without an edit here; `{projectName}` is no option, Nx resolves it in commands only. The globs also match apps that deploy no Hosting, so a change to any app's `project.json` reruns the spec (a few seconds) — cheaper than a list that a new app silently misses.
- **The spec asserts its own inputs.** A new test in `deploy-targets.spec.ts` reads `tools/deploy/project.json` and expects the test target's inputs to name `"..."` and both globs. Dropping them edits `tools/deploy/project.json`, which makes `tools-deploy` affected itself, so the spec runs and fails.
- **Docs.** `CLAUDE.md`'s Cloud Functions section (where it says the spec holds every Hosting deploy) gets one clause: `tools-deploy:test` names every app's `project.json` and the root `firebase.*.json` as inputs, so a change to a deploy target reruns it.
- **Release impact: none.** `tools/deploy/` holds no deploy input of any app; `node tools/ci/release-affected.mjs --base=origin/main --head=HEAD --target=deploy` prints nothing for the change.

## Acceptance

1. `nx show project tools-deploy --json` lists, for `test`, the target defaults' inputs followed by `{workspaceRoot}/apps/*/project.json` and `{workspaceRoot}/firebase.*.json`.
2. On the branch head, with only `apps/pacetrainer/project.json` changed in the working tree, `npx nx show projects --affected --base=HEAD` lists `tools-deploy`; with only `firebase.pacetrainer.json` changed, likewise.
3. `deploy-targets.spec.ts` fails when the inputs are removed from `tools/deploy/project.json` (checked by hand, reverted).
4. The spec still fails for a broken deploy target: checked by hand against a temporary edit of `apps/pacetrainer/project.json` that drops `--non-interactive`, and one that removes the live check (both reverted).
5. `npx nx test tools-deploy`, `npx nx test tools` (its `target-inputs.test.mjs` and `release-affected.test.mjs` included), `npx nx lint tools-deploy`, `npx nx typecheck-specs tools-deploy` and `npx nx format:check` pass.
6. `node tools/ci/release-affected.mjs --base=origin/main --head=HEAD --target=deploy 2>/dev/null` prints nothing.

## Open questions

None.
