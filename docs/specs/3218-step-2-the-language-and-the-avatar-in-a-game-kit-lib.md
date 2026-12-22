# Bacteria Wars: the language and the avatar in a game-kit lib (step 2)

Issue: [#3218](https://github.com/WolfSoko/wol-sok-mono/issues/3218), step 2 of 2, tracked in [#2370](https://github.com/WolfSoko/wol-sok-mono/issues/2370). Step 1 ([spec](3218-arch-move-the-game-s-cloud-client-storage-4-9k-loc-into-a-lib-of-its-own-so-the-admin-stops-depending-on-the-34-5k-loc-game-lib.md), PR [#3505](https://github.com/WolfSoko/wol-sok-mono/pull/3505), deployed) moved the cloud client into `feat-bacteria-cloud`. This step is its own PR ("Part of #3218").

## Goal

After step 1 the admin (`feat-lazy-bacteria-wars-admin`, tag `feature:admin`) takes only four names from the game lib, through `@wolsok/feat-lazy-bac-game/admin-kit`:

- `SPLASH_ID`: the id of the loading splash, which the admin removes;
- `I18nService`: the admin reads the language and the locale the game speaks, and `t()` for the names of the simulation resolutions in its balance view;
- the type `TranslationKey`, used only to cast that one key;
- `AvatarComponent`: the players' pictures in the player and profile views.

For these four, the project graph has an edge from the admin to the whole game lib (35k lines of non-spec TypeScript), so every change to the game makes the admin affected, and `.oxlintrc.json` must allow `feature:admin` → `feature:lazy`. Remove that edge:

- `npx nx graph` shows no edge `feat-lazy-bacteria-wars-admin` → `feat-lazy-bacteria-game`;
- `feature:admin` no longer lists `feature:lazy`, so the boundary rule itself enforces "the admin never reaches the game";
- a change to the game's texts, menus or HUD no longer makes the admin affected.

No behaviour changes: the game and `/admin` speak the same language from the same single service instance; the avatars look and read the same.

## Non-goals

- Moving the game's texts (`lib/i18n/texts/`, about 3.4k lines) or the game's `t()`. They change with the game (24 of the game lib's 255 commits since 2026-10-01 touched them). In a lib the admin depends on, every text change would make the admin affected again.
- Changing the language detection, the stored choice (`GameSettingsService`) or a text.
- Editing ADR 0011 or 0012: they record the decisions of their time, `admin-kit` included.

## Decisions

1. **Split the language from the texts.** The language state moves out of `I18nService`: the browser's detected language, the player's choice, `language`, `locale` and `setLanguage`. It goes into a new root service, `GameLanguage`, in the new lib. The game's `I18nService` keeps the texts (`GAME_TEXTS`, `useDictionaries`, `t`) and delegates `language`, `locale` and `setLanguage` to `GameLanguage`, with the same public API. None of the 42 non-spec game files that use it changes, nor the app's `pwa-updates.ts`. Both services stay `providedIn: 'root'`, so the game and `/admin` share one `GameLanguage` in the app's root injector, as they share one `I18nService` today. Like `I18nService` today, `GameLanguage` keeps the choice in memory only. The stored choice stays where it is: the `language` field of `GameSettingsService`'s `bacteria-game.settings`, which the settings restore through `I18nService.setLanguage` on every visit. Key, value format and that path stay unchanged, so a player's chosen language survives the deploy.
2. **The admin's texts come only from its own dictionaries.** `AdminI18n` injects `GameLanguage` in place of `I18nService`. `gridName` reads the four simulation resolution names (`low`, `normal`, `high`, `ultra`; English and German) from the admin's own `en.ts`/`de.ts` (a `grids` group), not from the game's `settings.display.simResolutions`. That repeats four short names, which is cheaper than an edge to the game's texts. A one-line comment there points to the game's `texts/en/settings.ts` and `texts/de/settings.ts`, so a rename is found. An unknown id still shows as itself. `TranslationKey` leaves the admin.
3. **A new lib `feat-bacteria-game-kit`.** It lives at `libs/features/bacteria-game-kit`, alias `@wolsok/feat-bacteria-game-kit`, tag `feature:game-kit` (as `feat-bacteria-rendering` and `feat-bacteria-sound`; it imports no Firebase, which that tag bans), prefix `feat-bac-kit`. It holds what the game's and the admin's screens share: `GameLanguage` and `AvatarComponent`, with its `avatar-art.ts` and specs. It depends on Angular, `@wolsok/utils-i18n` and the engine (the avatar's `Avatar`, `AVATAR_COUNT`, `COLONY_COLORS`, `seeded`). This was the step 1 spec's open question; neither existing game-kit lib fits, since rendering and sound are about the stage, not the screens' shared pieces.
4. **Entries.** The kit has two entries, each a file in `src/` with its alias in `tsconfig.base.json` and, where the game's build imports it, an `ng-package.json` folder of its own:
   - `@wolsok/feat-bacteria-game-kit` (`src/index.ts`): `AvatarComponent` and `GameLanguage`.
   - `@wolsok/feat-bacteria-game-kit/language` (`src/language.ts`): `GameLanguage` only. The game's `I18nService` is in the game's `/start` entry, and `check-stable-chunks.mjs` fails the start if it holds engine code beyond `/site`, `/texts` and `/guards`. The avatar's art imports the engine's main entry, so `I18nService` imports the kit only through `/language`. The kit's `CLAUDE.md` states that rule.
5. **The avatar's own label.** Today `AvatarComponent` falls back to the game's text `social.avatar` ("Avatar" in both languages) for screen readers. In the kit it takes its fallback from a two-language constant of its own, read with `GameLanguage`. The game's `social.avatar` key goes, since no other file uses it, and so does the component's dependency on the game's texts. The `label` input stays as it is.
6. **The selector follows the prefix.** `feat-lazy-bac-game-avatar` becomes `feat-bac-kit-avatar` in the 13 files that use it (game and admin), and `eslint.config.mjs` gains the kit's prefix (`featBacKit`, `feat-bac-kit`).
7. **`SPLASH_ID` moves to the engine's `/site` entry.** That entry holds the game site's paths and URLs, which load at start; a name enters it "with its first consumer outside the engine", and the admin is one. `lib/splash.ts` keeps the splash behaviour and imports the constant. The game's `index.ts` and `legal.ts` keep re-exporting it, so the app and the legal pages change nothing and stay light.
8. **`admin-kit` goes.** No admin file imports it any more, so `src/admin-kit.ts`, its alias in `tsconfig.base.json` and its skip in `workspace-federation.js` are removed. The admin's `test-setup.ts` no longer provides the game's texts (`gameTextsForSpecs`), since no admin file reads them. `.oxlintrc.json` drops `feature:lazy` from `feature:admin`; `feature:admin` keeps `feature:game-kit`. If any admin file still reached the game, boundary lint would fail.
9. **Project setup** copies `feat-bacteria-cloud`'s:
   - an `@nx/angular:ng-packagr-lite` `build` (the game builds with ng-packagr-lite and reads every lib it imports from that lib's build output);
   - the inferred Jest `test` with `coverage: true`, plus `typecheck-specs` and `lint-templates`;
   - the zoneless `test-setup.ts` and the same `tsconfig.*` files;
   - `package.json`: peers `@angular/core`, `@wolsok/utils-i18n`, `@wolsok/feat-shared-bacteria-engine`; `sideEffects: false`; MIT;
   - `README.md` and `CLAUDE.md`.

   The game's `package.json` gains the kit as a peer. The kit and its `/language` entry are skipped in `tools/federation/workspace-federation.js`, as `feat-bacteria-cloud` is, so no federated app could load a second copy of `GameLanguage`.

10. **Docs.** Root `CLAUDE.md` changes in:

- "Native Federation": the skip list loses `admin-kit` and gains the kit;
- the admin's sentence: it takes nothing from the game; the splash id comes from the engine's `/site`, the language and the avatar from the kit;
- "Dependency Constraints": `feature:admin` without `feature:lazy`.

The game lib's `CLAUDE.md` and `README.md` (i18n and social sections) say where `GameLanguage` and the avatar live now. `docs/architecture/README.md` is regenerated.

## Acceptance

1. `npx nx graph --file` shows no edge `feat-lazy-bacteria-wars-admin` → `feat-lazy-bacteria-game`, and the kit has no edge to the game, the admin or `feat-bacteria-cloud`.
2. `.oxlintrc.json`'s `feature:admin` constraint no longer lists `feature:lazy`, and boundary lint is green.
3. `libs/features/lazy/bacteria-game/src/admin-kit.ts` and its alias are gone; `grep` finds `@wolsok/feat-lazy-bac-game` nowhere in `libs/features/lazy/bacteria-wars-admin`.
4. A change only to a game text (`lib/i18n/texts/en/common.ts`) or a menu file does not make the admin or the kit affected (`nx show projects --affected --files=…`).
5. `nx run-many -t test,typecheck-specs,lint,lint-templates,build` is green for `feat-bacteria-game-kit`, `feat-lazy-bacteria-game`, `feat-lazy-bacteria-wars-admin`, `feat-shared-bacteria-engine` and `bacteria-game-remote`, and `nx test tools` is green.
6. `bacteria-game-remote`'s production build passes its budgets and `check-lazy-admin.mjs`, `check-stable-chunks.mjs` and `check-light-legal-pages.mjs`.
7. One language, kept:
   - the game's `setLanguage` is seen by the admin, shown in two specs. In `bacteria-game-remote`, the app the game and `/admin` run in, the game's `I18nService.setLanguage('de')` changes the app's one root `GameLanguage`. In the admin, `AdminI18n` (texts, locale, `gridName`) follows that `GameLanguage`. The admin's index exports only its routes, so the app spec doesn't reach `AdminI18n` itself;
   - a game spec shows that a stored `{ language: 'de' }` in `bacteria-game.settings` is restored into `GameLanguage`;
   - the admin's `gridName` gives the same names as the game's settings in both languages.
8. Load check, as the manager asked for step 2:
   - The shell (`angular-examples`) has hosted no game since #3368; its old game URL `/bacteriaGame/…` sends the browser to the game site (`game-site-redirect.ts`), so "through the shell" means that redirect. `angular-examples`' e2e `bacteria-wars.spec.ts` checks it and that the shell loads nothing of the game.
   - Standalone, the `bacteria-game-remote` e2e against the emulators covers the start, `/admin` and the way back (`bacteria-game-remote.spec.ts`), and a guest's sign-in and cloud save kept across visits (`cloud-save.spec.ts`). It runs in CI, and locally if the emulator ports are free.
   - After the deploy, the live site loads and shows the game's first screen. On production I only open the site and write no account data.
9. `federation-shared-singletons:test` is green.
10. `docs/architecture/README.md` is regenerated: no cycle, no tag violation.

## Open questions

- None blocking. If the manager prefers the admin to read the game's resolution names rather than repeat four of them, the alternative is to move those names into the engine's `/texts` entry with a German version. That is bigger, and the engine's texts are English only today.
