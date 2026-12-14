# Plan: CI guard steps and the nx affected claim (#3436)

Spec: [docs/specs/3436-…](../specs/3436-ci-guard-steps-and-claude-md-rest-on-a-wrong-claim-about-nx-affected.md).

1. **Helper `assertToolsTestReads`** — `tools/ci/workspace-projects.mjs`: reads `tools/project.json`'s `test` inputs, keeps the `{workspaceRoot}/` patterns and asserts each given path matches one; its doc names the legacy affected mode. Correct `assertRunsOnEveryCiRun`'s doc (a step is needed where no `tools:test` input matches the checked files). Test first: a case in `tools/ci/workspace-projects.test.mjs` (or the nearest existing spec) for a matched and an unmatched path.
2. **Federation guard** — `tools/ci/federation-dev-output.test.mjs`: swap the step check for `assertToolsTestReads` over every `project.json` and `ci-cd.yml`; fix its header comment. Remove the step from `ci-cd.yml`.
3. **Graphify guard** — `tools/ci/graphify-skill.test.mjs`: same, over the skill's files, `docs/graphify.md`, `.claude/settings.json`, `.oxfmtrc.json`. Remove the step; correct `docs/graphify.md`.
4. **Remaining three** — comments in `ci-cd.yml`, `target-inputs.test.mjs`, `script-tsconfig.test.mjs`, `root-lint.test.mjs` give the true reason.
5. **CLAUDE.md** — Linting & Formatting, Native Federation, Testing, graphify sections.
6. Checks: `npx nx format:write`, `npx nx test tools`, `npx nx affected -t lint,lint-templates`. One commit `fix(tools): …`.
