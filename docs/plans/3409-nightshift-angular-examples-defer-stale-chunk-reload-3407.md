# Plan #3409: shell reloads on stale `@defer` chunks

Spec: `docs/specs/3409-nightshift-angular-examples-defer-stale-chunk-reload-3407.md`.

1. **Handler** (done in PR #3413's commits `d8e8d70`, `ef5e7f2`): `apps/angular-examples/src/app/core/stale-bundle-error-handler.ts` with `StaleBundleErrorHandler` and `provideShellErrorHandler()`; `core.module.ts` provides it in place of `provideErrorReports`; `core.module.spec.ts` updated. Commit `fix(angular-examples): ...`.
2. **Specs for the production form and the report** (`stale-bundle-error-handler.spec.ts`): bare `NG0750` reloads; the error is passed to `reportError` for a stale chunk and for any other error. Commit `test(angular-examples): ...`.
3. **Spec and plan docs** (this file and the spec). Commit `docs(angular-examples): ...`.
4. Checks: `npx nx format:write`, `npx nx run-many -p angular-examples -t test,lint,lint-templates,typecheck-specs`, `npx nx build angular-examples -c production`.
