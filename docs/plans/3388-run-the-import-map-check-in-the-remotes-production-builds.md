# Plan #3388: Run the import map check in the remotes' production builds

Spec: `docs/specs/3388-run-the-import-map-check-in-the-remotes-production-builds.md`.

1. **Guard test first** (red): `tools/ci/federation-import-map-check.test.mjs`
   with the checks of spec decision 5, reusing `readProjects` and
   `assertRunsOnEveryCiRun` from `tools/ci/workspace-projects.mjs`. It fails
   for both remotes today. Commit with task 2.
2. **Wire the remotes** (green): in `apps/fourier-analysis-remote/project.json`
   and `apps/shader-examples-remote/project.json` rename `build` to
   `build-federation`, add the run-commands `build` after it, point
   `extract-i18n` at `:esbuild`. In
   `tools/federation/shared-singletons/project.json` depend on both remotes'
   `build-federation`. Add the step "Federated apps check their import map"
   to `ci-cd.yml`. Run `node --test tools/ci/*.test.mjs`, both remotes'
   `build:production`, `npx nx test federation-shared-singletons`.
   Commit `feat(tools): run the import map check in the remotes' production builds`.
3. **Remote-shaped fixture** in `tools/build-checks/unresolved-imports.test.mjs`
   (spec decision 6). Commit `test(tools): ...`.
4. **Docs**: `CLAUDE.md` Native Federation section (spec decision 7), spec
   and plan. Commit `docs(tools): ...`.
5. Format, lint (`npx nx affected -t lint,lint-templates`), `npx nx test tools`,
   push, PR with `Closes #3388`.
