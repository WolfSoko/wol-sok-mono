# Plan #3346: `/webassemblyTests` renders again

Spec: `docs/specs/3346-angular-examples-webassemblytests-renders-a-blank-page-dev-and-live.md`. Branch off `main`; checks before each commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`.

1. **E2E smoke test, red first.** `apps/angular-examples/e2e/webassembly-tests.spec.ts`: open `/webassemblyTests`, expect the card title, click "Calc fibonacci!", expect "Result for", and no module load/link error in `pageDiagnostics`. Run against `main`'s dev server: red. Commit `test(angular-examples): ...`.
2. **Named export check, red first.** `tools/build-checks/unresolved-imports.mjs` (or a sibling `missing-exports.mjs`): for each inspected script, bundle it with resolvable bare imports pointed at their shared bundle and collect "No matching export" errors; `check-import-map.mjs` reports them (exit 1). Tests in `unresolved-imports.test.mjs` (or a sibling test): a named import the bundle lacks is reported with specifier, name and script; a default import, a present name and an `export *` bundle pass. Run the check on `main`'s production build of the shell: red on `@assemblyscript/loader`. Commit `fix(tools): ...`.
3. **Skip the package.** `apps/angular-examples/federation.config.js`: `'@assemblyscript/loader'` in `skip` with its reason. Dev e2e green, production build and check green, page served from the production build without console error. Commit `fix(angular-examples): ...`.
   3a. **Typed n** (found while building): `WasmTestService.setFibN`, the component hands the form's value over before each calculation, `wasm-test.component.spec.ts`; Akita transformed in the lib's Jest config. Commit `fix(feat-lazy-wasm-test): ...`.
4. **Docs.** CLAUDE.md Native Federation note; spec and plan. Commit `docs(angular-examples): ...`.
5. PR with `Closes #3346`, review by a fresh subagent, acceptance list in the PR body, merge request.
