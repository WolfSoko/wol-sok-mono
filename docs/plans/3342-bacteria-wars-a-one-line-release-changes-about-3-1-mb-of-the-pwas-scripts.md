# Plan: a one-line release changes about 3.1 MB of the PWA's scripts (#3342)

Spec: `docs/specs/3342-bacteria-wars-a-one-line-release-changes-about-3-1-mb-of-the-pwas-scripts.md`.

Measured with a prototype before the spec, so the numbers in the spec are
real. Commits are on `claude/epic-allen-r94497`.

1. **Release out of the environment.** `apps/bacteria-game-remote/src/release.ts`
   (`errorReports`) and `release.spec.ts`. `environment.type.ts`: `sentry`
   without `release`. `environment.prod.ts`: drop `releaseName`.
   `bootstrap.ts` and `app.config.ts`: `errorReports(environment.sentry)`.
   `environment.spec.ts`: no environment holds `WORKSPACE_VERSION`.
2. **Texts through DI.** Game lib: `I18nService` (signal `dictionaries`,
   `useDictionaries`, optional `GAME_TEXTS` start value, throw without
   texts), `i18n/provide-game-texts.ts`, `src/texts.ts` (entry `/texts`),
   `GameDictionaries` in `dictionaries.ts`, the `provideGameTexts` export.
   `tsconfig.base.json` path, skip in the remote's `federation.config.js`. Remote:
   `provideGameTexts(GAME_DICTIONARIES)` in `app.config.ts` and on
   `entry.routes.ts`.
3. **Specs.** `testing/game-texts.ts` (`gameTextsForSpecs`) in the
   `/testing` entry, used by the `test-setup.ts` of the game lib, the admin
   lib and the remote (after the preset's import, which loads the compiler).
4. **Guard.** `input-label.ts` lists its named inputs (type import of the
   texts), with a spec against `controls.keys`. `.oxlintrc.json`: an override
   on the game lib's `src/lib/**` (specs off) and the same pattern in the
   watch override.
5. **Docs.** Root `CLAUDE.md` (Native Federation: the `texts` entry), the
   game lib's `CLAUDE.md` (Texts section).
6. **Checks.** `npx nx format:write`; `test`, `typecheck-specs`, `lint`,
   `lint-templates` for `feat-lazy-bacteria-game`, `feat-lazy-bacteria-wars-admin`,
   `bacteria-game-remote` and `angular-examples`. Then two production builds
   (as is, and version plus one text) with the renamed scripts listed in the
   PR, the budgets from the build log, and the game checked in the browser
   on its own site and in the shell (e2e).
