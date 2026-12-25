# Plan #3523, step 1: Nx 24 with the legacy affected mode

Spec: [docs/specs](../specs/3523-update-to-nx-24-and-choose-the-affected-mode-on-purpose-legacy-or-task-selection.md)

1. **Update the packages.** `package.json` (`nx`, `@nx/*`, `allowScripts`), the `@nx/vite` entries of `apps/pacetrainer`, `apps/rollapolla-analog` and `libs/shared/data-access`, and the lockfile. Check: `npx nx --version`, `renovate-npm.test.mjs`. Commit: `chore(deps): update Nx to 24.1.1`.
2. **Keep the affected mode.** First `tools/ci/affected-mode.test.mjs`, red; then `affected.legacy: true` in `nx.json`. Update the comments that call legacy the default (`tools/ci/workspace-projects.mjs`, `tools/deploy/deploy-targets.spec.ts`, `tools/ci/release-affected.mjs`).
3. **Vitest and typecheck.** `nx.json` (`plugins`, `targetDefaults`), the three `project.json` files. Extend `tools/ci/jest-inferred.test.mjs`, or a sibling, so `codeCoverage` never reaches a CLI-run target. Check: the three tests with `-c ci` write their `lcov.info`.
4. **Readiness.** First the test in `libs/shared/e2e-server/src/lib/nx-server.spec.ts`, red; then `readyWhen` in the apps' `project.json`. Drop the gate names from `nx-server.ts`. Check: one e2e suite per kind of server.
5. **The remaining migrations.** The SCAM defaults and the esbuild input.
6. **Docs.** `CLAUDE.md` (stack, affected mode, e2e readiness, typecheck, Vitest), `README.md`, `docs/ARCHITECTURE.md`, `.github/copilot-instructions.md`.
7. **Check.** Graph diff against Nx 23, `node --test "tools/**/*.test.mjs"`, format, lint, the plugin's e2e, then CI.
