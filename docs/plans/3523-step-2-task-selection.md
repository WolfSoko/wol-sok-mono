# Plan #3523, step 2: task selection in CI

Spec: [docs/specs](../specs/3523-step-2-task-selection.md)

1. **Gap test, red.** `tools/ci/affected-gaps.test.mjs`, with what it needs exported from `tools/ci/release-affected.mjs`. It fails on `angular-examples` alone.
2. **Input fix, green.** `apps/angular-examples/project.json` (D2), the exceptions with their reason in the test. Commit: `fix(angular-examples): rebuild when the version scripts change`.
3. **Switch.** `tools/ci/affected-mode.test.mjs` first, then `nx.json`. Commit: `chore(nx): pick CI tasks by their inputs`.
4. **Comments and docs.** `CLAUDE.md`, `workspace-projects.mjs`, `deploy-targets.spec.ts`, `typecheck-specs.mjs` and the two federation guards.
5. **Check.** Guards and release selection measured for the PR body, `tools:test`, lint, format, CI.
