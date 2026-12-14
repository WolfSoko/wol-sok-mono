# Plan #3299: one `utils-i18n` lib

Spec: [docs/specs/3299-…](../specs/3299-arch-one-utils-i18n-lib-for-the-language-locale-and-translation-helpers-that-portfolio-copied-from-the-game-engine.md). One PR, `Closes #3299`.

1. **Create the lib** (`refactor(utils-i18n): …`)
   - Files: `libs/utils/i18n/{project.json,package.json,README.md,jest.config.ts,tsconfig*.json,src/index.ts}` (layout of `utils-stale-bundle`), `tsconfig.base.json` path `@wolsok/utils-i18n`.
   - `git mv` the engine's `i18n/language.ts`, `translation.ts` and their specs into `src/lib/`; add `Localized<T>` and a spec line for it; generalise the doc comments.
   - Tests: `npx nx test utils-i18n` (the moved specs), `typecheck-specs`, `build`.
2. **Engine takes it** (same commit series)
   - `game-text.ts`, `engine-texts.ts`, `engine-texts.spec.ts`, `site/watch-links.ts` import `@wolsok/utils-i18n`; `index.ts` drops the re-exports.
   - `project.json` `perf` inputs + `tools/perf/engine-bench.json` `reads` name the lib.
   - Tests: engine `test` (incl. `perf-inputs.spec.ts`, `engine-bundle.spec.ts`).
3. **Game lib, admin, functions**
   - Rewrite the 38 game-lib imports, `admin-kit.ts` keeps only `I18nService`/`TranslationKey`; admin's `admin-i18n.service.ts`, `de.ts` import directly; functions' `site/render.ts`, `site/layout.ts`.
   - Federation: `skip` entry in `workspace-federation.js`.
   - Tests: `test` of the game lib, admin, functions; functions `build` and grep of `dist` for `@wolsok/utils-i18n`.
4. **Portfolio**
   - Delete `i18n/language.ts`, `i18n/translation.ts`; imports from `@wolsok/utils-i18n`; `I18nService.fill` calls `format`.
   - Tests: portfolio `test`, `build`.
5. **Docs**
   - `npm run arch:diagrams`; CLAUDE.md mentions of the engine's i18n helpers if any.
6. **Checks before each commit**: `npx nx format:write`, `npx nx affected -t lint,lint-templates`; before push `npx nx affected -t test,typecheck-specs,build`.
