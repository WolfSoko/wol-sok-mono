# Bacteria Wars game kit

Rules for working on `libs/features/bacteria-game-kit`, on top of the repo's
`CLAUDE.md`.

What the screens of the game (`feat-lazy-bacteria-game`) and of its admin
area (`feat-lazy-bacteria-wars-admin`) share, split out of the game (#3218)
so the admin needs nothing of the game lib.

- **Tag `feature:game-kit`**, as the rendering and sound libs: it may take
  `feat-shared`, `shared`, `utils` and `api` (the engine, `utils-i18n`) and
  bans Firebase, `@angular/fire` and NgRx. It imports nothing of the game,
  the admin or `feat-bacteria-cloud`; `feature:lazy` and `feature:admin` use
  it, never the reverse. Components take the prefix `feat-bac-kit`.
- **`GameLanguage`** (`src/lib/game-language.ts`) is the language the game
  and the admin speak: the browser's, or the player's choice, and its
  locale. One root instance serves both. It holds no texts: the game's
  `I18nService` translates the game's texts and hands `language`, `locale`
  and `setLanguage` on to it, the admin's `AdminI18n` reads it for its own
  dictionaries. It keeps the choice in memory only; the game's
  `GameSettingsService` stores it (the `language` setting of
  `bacteria-game.settings`) and sets it again once the game loads on a
  visit; until then, as on an `/admin` opened by itself, it follows the
  browser.
- **`AvatarComponent`** (`feat-bac-kit-avatar`) draws a player's picture:
  a bacterium from `avatar-art.ts`, a photo or an upload, with the drawn
  bacterium standing in for an image that fails to load. Its screen-reader
  fallback is its own constant (`AVATAR_LABEL`), not a game text.
- **Entries.** Each is a file in `src/` with its alias in
  `tsconfig.base.json` and, where the game's build imports it, an
  `ng-package.json` folder of its own (`language/`), since the game builds
  with ng-packagr-lite from this lib's build output. Both are skipped in
  `tools/federation/workspace-federation.js`, so no federated app loads a
  second `GameLanguage`.
  - `@wolsok/feat-bacteria-game-kit` (`src/index.ts`): `AvatarComponent` and
    `GameLanguage`.
  - `/language` (`src/language.ts`): `GameLanguage` only, for the game files
    its start loads (`I18nService` is in the game's `/start`). The avatar's
    art imports the engine's main entry, which `check-stable-chunks.mjs`
    keeps out of the start, so such a file never takes the index.
- Specs run here (`npx nx test feat-bacteria-game-kit`).
