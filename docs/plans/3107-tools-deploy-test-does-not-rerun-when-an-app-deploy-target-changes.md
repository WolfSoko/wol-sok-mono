# Plan #3107: make tools-deploy affected by the deploy targets it checks

Spec: `docs/specs/3107-tools-deploy-test-does-not-rerun-when-an-app-deploy-target-changes.md`. Branch `3107-deploy-targets-affected` off `main`, one PR.

## 1. The spec asserts its own inputs (red)

- Files: `tools/deploy/deploy-targets.spec.ts`: a test that `tools/deploy/project.json`'s `test` inputs name `"..."`, `{workspaceRoot}/apps/*/project.json` and `{workspaceRoot}/firebase.*.json`, with a comment why (Nx marks a project affected through its `{workspaceRoot}` inputs, in its default legacy affected mode).
- Test: `npx nx test tools-deploy` fails on the new test only.

## 2. Add the inputs (green)

- Files: `tools/deploy/project.json` (`targets.test.inputs`).
- Test: `npx nx test tools-deploy` green; `nx show project tools-deploy --json` shows the merged inputs; the affected checks of spec acceptance 2 and the hand checks of 3 and 4.
- Commit (with step 1): `fix(tools-deploy): rerun the deploy-targets spec when an app's deploy target changes`

## 3. Docs

- Files: `CLAUDE.md` (Cloud Functions section, the sentence on `deploy-targets.spec.ts`), spec and plan.
- Commit: `docs(tools-deploy): spec, plan and CLAUDE.md for the deploy-targets inputs`

## Before each commit

`npx nx format:write`, `npx nx affected -t lint,lint-templates`; before the push `npx nx test tools-deploy`, `npx nx test tools`, `npx nx typecheck-specs tools-deploy` and spec acceptance 6.
