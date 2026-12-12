# Plan 3380: Sentry release from the project name

Spec: [docs/specs/3380-…](../specs/3380-shared-error-reports-derive-the-sentry-release-from-the-project-name-drop-the-version-from-app-environments.md).

1. **shared-error-reports takes the project** — `libs/shared/error-reports/src/lib/{error-reports,sdk}.ts`, `error-reports.spec.ts`. Spec first: `startErrorReports('app', OPTIONS)` inits with `release: releaseName('app')`; `ErrorReportOptions` without `release`. `sdk.ts` re-exports `releaseName`; `sentryOptions(options, release)`. Commit `feat(shared-error-reports): ...` together with steps 2 and 3, since the signature change breaks both apps' builds otherwise.
2. **angular-examples** — `environment.prod.ts` drops `release`, `bootstrap.ts` calls `startErrorReports('angular-examples', environment.sentry)`, `environment.spec.ts` checks no version; `version` leaves `Environment` for `core/app-version.token.ts` (`APP_VERSION`), injected by `AppComponent`; `app.component.spec.ts` provides the token.
3. **bacteria-game-remote** — delete `src/release.ts` and `release.spec.ts`; `main.ts` passes `'bacteria-wars'`; `environment.type.ts` uses `ErrorReportOptions`.
4. **Docs** — `CLAUDE.md`'s Sentry paragraph names the new call.
5. **Checks** — `nx run-many -t test,lint,lint-templates,typecheck-specs -p shared-error-reports angular-examples bacteria-game-remote`, `nx format:write`.
6. **Build comparison** — two production builds of angular-examples with different `version.json`, diff the script names, list them in the PR.
