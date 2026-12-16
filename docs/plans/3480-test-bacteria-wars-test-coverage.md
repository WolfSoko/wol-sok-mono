# Plan #3480: Bacteria Wars test coverage

Spec: `docs/specs/3480-test-bacteria-wars-test-coverage.md`.

1. **Spec and plan** — the two docs. Commit
   `docs(bacteria-wars-functions): spec and plan for the coverage gate (#3480)`.
2. **Merge reports per project in the CI table** — test first in
   `tools/ci/coverage-summary.test.mjs`: two reports of one file merge line by
   line (lines, branches, functions); a report in
   `emulator/apps/<app>/lcov.info` is named by `apps/<app>/project.json`; the
   existing totals cases keep passing. Then `tools/ci/coverage-summary.mjs`:
   parse records per file, merge by project, name by the nearest
   `project.json`. Run `npx nx test tools`, `npx nx lint tools`,
   `npx nx typecheck-tools tools`. Commit
   `feat(tools): merge the coverage reports of one project in the CI table`.
3. **Remote: specs for the route loaders and the analytics loader** — new
   `app.routes.spec.ts`, a case in `analytics.spec.ts`. Run
   `npx nx test bacteria-game-remote --coverage`. Commit
   `test(bacteria-game-remote): cover the route loaders and the analytics loader`.
4. **Remote: threshold** — `collectCoverageFrom` and `coverageThreshold` in
   `apps/bacteria-game-remote/jest.config.ts` from step 3's figures; check that
   `-c ci` passes and fails with a temporary higher threshold. Commit
   `test(bacteria-game-remote): fail CI when coverage drops`.
5. **Functions: unit threshold** — `collectCoverageFrom` and
   `coverageThreshold` in `apps/bacteria-wars-functions/jest.config.ts`; same
   checks. Commit `test(bacteria-wars-functions): fail CI when unit coverage drops`.
6. **Functions: emulator coverage and threshold** — `jest.emulator.config.ts`
   collects coverage into `coverage/emulator/apps/bacteria-wars-functions`
   (lcov, text-summary), takes `collectCoverageFrom` from `jest.config.ts`, and
   gets its threshold; run `npx nx test-emulator bacteria-wars-functions`
   (background), then `node tools/ci/coverage-summary.mjs` to see the merged
   row. Commit `test(bacteria-wars-functions): measure and gate the emulator specs' coverage`.
7. **Docs** — `CLAUDE.md` Testing and Cloud Functions lines. Commit
   `docs(bacteria-wars-functions): coverage gate in CLAUDE.md`.
8. **Checks, PR, review, test, merge** — `npx nx format:write`,
   `npx nx affected -t lint,typecheck,typecheck-specs,typecheck-tools,test`;
   PR with `Closes #3480`; subagent review against the spec; acceptance list in
   the PR description; merge request.
