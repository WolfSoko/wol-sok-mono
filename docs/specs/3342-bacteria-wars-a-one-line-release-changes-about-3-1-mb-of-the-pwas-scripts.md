# Bacteria Wars: a one-line release changes about 3.1 MB of the PWA's scripts (#3342)

## Goal

A release that changes only the version and one text renames only a few
small script files of `bacteria-game-remote`. Today the PWA's service worker
(`ngsw-config.json`, group `app`: `/*.js`, prefetch) downloads those again
before the update counts as installed. That slows the start-update wait of
#3340 on mobile lines.

## Measured cause

Three production builds of `bacteria-game-remote:build:production` from
`main` at `918c073`: A as it is, B with only `version.json` bumped, and C with
the version bumped and one English text changed (`menu.more`).

| Change                | Renamed scripts | Bytes   |
| --------------------- | --------------- | ------- |
| version only (A → B)  | 6               | 0.90 MB |
| one text only (B → C) | 56              | 3.15 MB |
| both (A → C)          | 57              | 3.16 MB |

esbuild names every chunk by a hash of its content, and that content includes
the hashed names of the chunks it imports. So a changed chunk renames every
chunk that imports it, and every chunk above those, all the way up to the
entry points.

- **The text.** `I18nService` imported `texts/dictionaries.ts` as a value.
  esbuild put all game texts into one 256 kB chunk with the engine's core
  (`achievement-ids`, `game-balance`, `geometry`, …), which almost every
  chunk imports. One changed word renamed 56 scripts: `Routes` (677 kB), the
  game's main chunk (588 kB), both copies of the texts-and-engine chunk
  (256 kB each), the arena (214 kB each), the privacy page (129 kB), `main`
  (77 kB), the admin area, the menus and the films. `input-label.ts` also
  imported `texts/en/controls` as a value.
- **The version.** `environment.prod.ts` held `sentry.release`
  (`releaseName('bacteria-wars')`). `entry.routes.ts`, `app.routes.ts`,
  `privacy.component.ts` and `bootstrap.ts` import that file. So the version
  sat inside `Routes` (677 kB) and in a 1 kB chunk whose new name also renamed
  the privacy page (129 kB), the bootstrap chunk (13 kB), the app's
  entry-route chunk and `main` (77 kB).

The federation build emits two script graphs that share no chunk: `main` (the
game's own site, 2.09 MB) and the exposed `Routes` (the shell's way in,
1.38 MB). The PWA prefetches both.

## Decisions

- **Volatile data stays out of shared chunks.** It is imported only by the
  few entry modules that hand it over at runtime.
- **The texts go in through DI.** `I18nService` keeps its synchronous `t()`
  but no longer imports the texts. It reads them from a signal that
  `provideGameTexts(dictionaries)` (an environment initializer, game lib main
  entry) fills. The texts are the new secondary entry
  `@wolsok/feat-lazy-bac-game/texts` (`GAME_DICTIONARIES`). It is skipped in
  the remote's own `federation.config.js`, not in `workspace-federation.js`,
  whose change would redeploy every federated app (the manager's condition on
  request 2277). The remote is the only app that imports it. Two places import
  it: the remote's `app.config.ts`, for the pages outside the entry route
  (watch page, admin, update offer), and `entry.routes.ts`, for the game in
  the shell. `t()` throws when no texts were provided, so a missing provider
  fails loudly instead of showing keys.
  - Why not `import()` the texts inside the lib: that specifier would live in
    `I18nService`'s chunk and rename it and every chunk that injects the
    service.
  - Why not a root `InjectionToken` only: inside the shell, the game's
    providers sit on the entry route, which a root-provided `I18nService`
    cannot see.
- **Specs get the texts from their setup.** `GAME_TEXTS` is an optional
  token that `I18nService` starts with. The setups of the game lib, the admin
  lib and the remote put `gameTextsForSpecs` (`/testing`) among the
  platform's `extraProviders`, which `TestBed.resetTestingModule()` (used in
  56 specs) leaves in place. No spec changes.
- **The release is added at the start only.** `environment*.ts` no longer
  holds a release (`sentry` is `Omit<ErrorReportOptions, 'release'>`). The
  remote's `src/release.ts` (`errorReports(sentry)`) adds
  `releaseName('bacteria-wars')`, imported only by `bootstrap.ts` and
  `app.config.ts`. Both sit in the bootstrap chunk. Sentry gets the same
  release as before.
- **A lint rule keeps it so.** An `.oxlintrc.json` override fails a value
  import of `i18n/texts/{dictionaries,en/*,de/*}` under the game lib's
  `src/lib/` (type imports are allowed; specs are exempt). The same pattern
  goes into the watch entry's override, which replaces the general one for
  its files. `input-label.ts` now lists its named inputs itself, and its spec
  checks the list against `controls.keys`. `environment.spec.ts` checks that
  no environment holds the version.

## Non-goals (follow-ups)

- **The exposed graph in the PWA's prefetch:** 1.38 MB of `Routes` and its
  chunks that the game's own site never loads. Raised to the manager as a
  follow-up, not changed here.
- Texts of the engine (`ENGINE_EN`) still live in the engine's chunks, and
  changing one still cascades. They change rarely; the engine is shared with
  the Cloud Functions.
- **Texts at start (accepted cost):** on the game's own site the texts
  (about 89 kB) now load with the bootstrap chunk, before Angular starts and
  before the start-update check of #3340, where the game route used to bring
  them after it. The update offer injects `I18nService` directly now, since
  the app config holds the texts anyway. With the service worker, the start
  serves them from its cache.
- The lint rule doesn't see a dynamic `import()` of the texts under
  `src/lib/`; `no-restricted-imports` checks static imports only.
- `Routes` itself still holds the game. A text change renames it (it inlines
  the texts in the exposed graph). Making the shell's entry lazy is a
  separate trade-off: one more round trip.

## Acceptance

1. The issue or PR lists which chunks changed and why (the tables above and
   in the PR).
2. Two production builds that differ only in the version and one text rename
   only a small, named set of scripts, well under 3.1 MB. Prototype: 5
   scripts, 0.95 MB (`Routes` 766 kB, texts 88 kB, `main` 77 kB, bootstrap
   13 kB, entry route 1 kB).
3. `allScript` (#3331) does not grow: the main graph measures within 1 kB of
   `main` (6,732,147 → 6,733,147 bytes over all scripts, budget unchanged).
4. Texts show on the game's own site, in its admin area, on the watch page
   and in the shell (`angular-examples` → Bacteria Wars). Unit specs and
   e2e stay green.
5. Sentry's release is still `bacteria-wars@v<version.json>`
   (`release.spec.ts`).

## Open questions

None.
