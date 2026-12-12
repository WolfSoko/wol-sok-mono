# 3380: shared-error-reports derives the Sentry release, app environments drop the version

Issue: [#3380](https://github.com/WolfSoko/wol-sok-mono/issues/3380). Related: [#3342](https://github.com/WolfSoko/wol-sok-mono/issues/3342), [PR #3377](https://github.com/WolfSoko/wol-sok-mono/pull/3377).

## Goal

The release version reaches the scripts of an app in as few, named places as possible, so a release renames only those scripts and the service worker downloads the rest from its cache. Concretely:

- `ErrorReportOptions` (`libs/shared/error-reports`) holds only what is static per app: `dsn` and `environment`.
- `startErrorReports(project, options)` takes the release project (`angular-examples`, `bacteria-wars`) and builds the release itself with `releaseName(project)` from `@wolsok/utils-version`.
- No app environment file holds the version or a release name.

## Non-goals

- What is reported to Sentry, and when (production only, #3236): unchanged.
- The functions' release (`apps/bacteria-wars-functions/src/error-reports.ts`): a Node bundle, no chunks, out of scope.
- Making the remaining renames (the generated version tag shown in the footer, the lazy Sentry chunk) disappear entirely.

## Decisions

1. **`releaseName` runs inside the lazy SDK chunk.** `sdk.ts` (loaded by `import()` only after a production start) re-exports `releaseName`, and `startErrorReports` calls it there. The version is then imported only by the Sentry chunk, which only production loads (in the game bundled into it, in the federated shell through the shared bundle `_wolsok_utils_version-*.js`), and not in the lib's eager module that `bootstrap.ts`, `main.ts` and the shell's error handler import. Calling it in `error-reports.ts` itself would put the version back into an eager chunk.
2. **The parameter is the release project, not the Nx project.** The game reports as `bacteria-wars` (the Sentry project and release `.github/actions/create-release` creates), while its Nx project is `bacteria-game-remote`. The parameter is named `project` and documented as the release project, matching `releaseName(project)`.
3. **`provideErrorReports(options)` keeps its signature.** It only checks whether reports run; it never needed the release.
4. **bacteria-game-remote drops its workaround.** `src/release.ts` and its spec go; `main.ts` calls `startErrorReports('bacteria-wars', environment.sentry)`; `Environment['sentry']` becomes the plain `ErrorReportOptions`.
5. **angular-examples' displayed version leaves the environment too.** `environment.version` (the generated git tag, shown in the footer as `angular-examples@<tag>`) changes with every release just like the release name, and the environment is imported by several shell modules. It moves to an `APP_VERSION` injection token (`core/app-version.token.ts`) that reads `environments/version.ts`, injected only by `AppComponent`. The acceptance point "no environment holds the version" needs it.

## Acceptance

1. No app environment file (`apps/*/src/environments/environment*.ts`) holds the version or a release name; the environment specs of angular-examples and bacteria-game-remote check it.
2. Sentry gets the same release name per app as before: `angular-examples@v<version.json>` and `bacteria-wars@v<version.json>`; the spec of `shared-error-reports` checks the `release` passed to `init`; each app passes its project as a literal in its start (`bootstrap.ts`, `main.ts`), unchanged from the names used today.
3. Two production builds of angular-examples that differ only in the version rename only a small, named set of scripts; the PR lists them.
4. The specs of `shared-error-reports`, `angular-examples` and `bacteria-game-remote` are green (with `typecheck-specs`, lint).

## Open questions

None.
