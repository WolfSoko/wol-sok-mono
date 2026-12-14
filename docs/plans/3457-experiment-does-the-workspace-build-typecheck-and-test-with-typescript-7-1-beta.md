# Plan #3457: TypeScript 7.1 beta experiment

1. **Spec and plan** — `docs/specs/3457-…md`, `docs/plans/3457-…md`. Commit `docs(tools): spec and plan for the TypeScript 7.1 beta experiment`.
2. **Throwaway checkout** — `git worktree add` of `main` in the scratchpad, `npm ci`, then `npm install typescript@7.1.0-beta --save-exact` (plus `overrides` if a nested 6.0 copy remains). Record `npm ls typescript` and the peer warnings. Nothing of it is committed.
3. **Probe the compiler API** — check which TS 5/6 API names (`createProgram`, `transform`, `sys`, `version`) `require('typescript')` still exports; that predicts which tools can run at all.
4. **Run the targets** — `nx run-many -t build,typecheck,typecheck-specs,typecheck-tools --skip-nx-cache --nxBail=false`, then `test` and `lint` the same way, each in background with output to the scratchpad; collect failing projects and their first error lines.
5. **Baseline check** — rerun a sample of the failures on the 6.0.3 checkout, to separate TS 7 breaks from environment breaks.
6. **Report** — `docs/reports/3457-typescript-7-1-beta.md`: version, override, per-project table, breaks grouped by area with cause and fix. Commit `docs(tools): TypeScript 7.1 beta findings for #3457`.
7. **PR, review, comment** — PR with spec, plan and report (`Closes #3457`), subagent review against the spec, report posted on #3457, merge request.
