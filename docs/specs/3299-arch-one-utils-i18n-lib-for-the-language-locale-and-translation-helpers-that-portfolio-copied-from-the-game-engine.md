# #3299 arch: one `utils-i18n` lib for the language, locale and translation helpers

Issue: [#3299](https://github.com/WolfSoko/wol-sok-mono/issues/3299), tracked in [#2370](https://github.com/WolfSoko/wol-sok-mono/issues/2370).

## Goal

The runtime i18n helpers (`Language`, `LANGUAGES`, `LOCALES`, `isLanguage`, `detectLanguage`, `Localized<T>`, `Plural`, `Entry`, `Dictionary`, `Translation<T>`, `EntryPath<T>`, `TranslationParams`, `lookUp`, `translate`, `format`) live once, in a new lib `libs/utils/i18n` (`@wolsok/utils-i18n`, tag `utils`, pure TypeScript, no Angular, DOM or engine import). The engine, the game lib, the admin, the functions' public site and portfolio take them from there; portfolio's copy is gone.

## Non-goals

- Merging the game's and portfolio's `I18nService`: their stores differ on purpose (portfolio keeps the choice in `localStorage` itself, the game through `GameSettingsService`).
- Changing any text, language, locale or placeholder rule. Behaviour stays byte-for-byte.
- The game-specific parts of the engine's `i18n/` folder (`game-text.ts`, `engine-texts.ts`, the English texts under `en/`): they stay in the engine.
- Renaming persisted names (the storage keys stay).

## Decisions

- **Move, don't copy, the engine's files.** `language.ts` and `translation.ts` move with `git mv` into `libs/utils/i18n/src/lib/`, with their specs, so history follows them. `Localized<T>` (portfolio only so far) joins `language.ts`. Doc comments say "the app" instead of "the game".
- **The engine's version wins over portfolio's.** Portfolio's `Translation<T>` is the engine's without the plural branch, and its `fill` is `format` for a plain string. Portfolio's texts are all strings, so the engine's `Translation<T>` gives the same type for them, and `format(text, …)` the same output as `fill(text, …)` (a string is an `Entry`).
- **No re-export from the engine or `admin-kit`.** The engine's `index.ts` drops the i18n helpers; `admin-kit` drops `translate`, `Dictionary`, `EntryPath`, `Plural`, `Translation`, `TranslationParams` and `Language` and keeps only the game's own `I18nService` and `TranslationKey`. Every consumer imports `@wolsok/utils-i18n` directly, so the generic concern has one public home and the engine's API shrinks.
- **The engine's perf inputs name the new lib's sources.** The engine bench bundles `index.ts`, which now reaches `libs/utils/i18n/src`. `perf-inputs.spec.ts` checks only `{projectRoot}`/`{workspaceRoot}` patterns, so the `perf` target gets `{workspaceRoot}/libs/utils/i18n/src/**/*` (minus specs) and the lib's `tsconfig.json` (which esbuild reads for those files; also in `engine-bench.json`'s `reads`). `^production` already covers it for Nx, but the explicit list is what the spec keeps honest.
- **The public replay pages' `t` fills through `format` too** (found while building): `apps/bacteria-wars-functions/src/site/texts.ts` had a third copy of the placeholder regex and its own `Lang = 'en' | 'de'`. `Lang` becomes the lib's `Language` and `t` calls `format(word, LOCALES[lang], params)`. The one difference, a missing value showing `{name}` instead of an empty string, never occurs: every caller passes the words' params.
- **Federation skip.** `@wolsok/utils-i18n` goes into the `skip` list of `tools/federation/workspace-federation.js` beside the engine: no federated app imports it today, and the game's helpers must not land in the shell's import map should one start to.
- **Layout like `utils-stale-bundle`.** `@nx/js:tsc` build, Jest in a Node environment, `package.json` with `tslib` only. Consumers whose `package.json` lists workspace dependencies get `@wolsok/utils-i18n` there.

## Acceptance

1. `detectLanguage`, `LOCALES`, `Translation<T>` and the placeholder regex (`/\{(\w+)\}/g`) are each defined once in the workspace (in `libs/utils/i18n`).
2. `apps/portfolio/src/app/i18n/` holds only `i18n.service.ts` (+ spec) and the texts.
3. `feat-lazy-bacteria-wars-admin` no longer takes `Dictionary`, `EntryPath`, `translate`, `Language` or `Translation` from `admin-kit`, and `admin-kit` no longer exports them.
4. The engine's `index.ts` exports none of the moved helpers.
5. `npx nx affected -t lint,lint-templates,test,typecheck-specs,build` is green, and `feat-shared-bacteria-engine`'s `perf-inputs.spec.ts` and `engine-bundle.spec.ts` pass (no unnamed input, no `node_modules` in the engine bundle).
6. The functions' esbuild bundle (`bacteria-wars-functions:build`) inlines `utils-i18n` (no `@wolsok/utils-i18n` import left in `dist`).
7. `docs/architecture/README.md` (regenerated with `npm run arch:diagrams`) shows `utils-i18n` with fan-in ≥ 4 and no fan-out but the implicit edge to the lint plugin `oxlint-workspace-rules` that every project has.
8. `tools/federation/workspace-federation.js` skips `@wolsok/utils-i18n`.

## Open questions

None.
