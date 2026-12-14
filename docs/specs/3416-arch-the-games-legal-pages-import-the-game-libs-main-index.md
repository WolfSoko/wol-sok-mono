# Spec #3416: the game's legal pages import the game lib's main index

## Goal

`/privacy` and `/impressum` of `bacteria-game-remote` are static text, but
`legal/legal-page.ts`, `privacy/privacy.component.ts` and
`impressum/impressum.component.ts` import `@wolsok/feat-lazy-bac-game` (the
lib's index). Their route chunks then import about 2.5 MB statically: the
game's chunk with its stage, Firestore and Material. The pages must load only
what they use, and lint and the build must fail when they reach the index or
the game again.

## Non-goals

- No change to what the pages say or show, or to the routes.
- No new entry of the lib unless `/start` proves too heavy (see Decisions).
- Other app files that import the index (`game.routes.ts`, behind the lazy
  game route; `environments/*`, type imports only) stay as they are.

## Decisions

1. **Site constants from the engine.** `GAME_SITE_URL`, `PRIVACY_POLICY_PATH`
   and `LEGAL_NOTICE_PATH` are the engine's (`site/legal-links.ts`); the game
   lib's index only re-exports them. The pages import them from
   `@wolsok/feat-shared-bacteria-engine`, as `app.routes.ts` already does.
2. **The rest from `/start`.** `SPLASH_ID`, `buyMeACoffeeUrl`, `GameAds`,
   `StatsConsent` and the type `AdNetworkName` are exported from
   `@wolsok/feat-lazy-bac-game/start`. `GameAds` and `buyMeACoffeeUrl`'s module
   already sit in `main` through `provideGameSupport`; `StatsConsent` needs only
   `ConsentPrompt` of `@wolsok/shared-analytics`, which `main` holds through
   `provideGameAnalytics`; `splash.ts` needs `films/skip-keys.ts` and
   `fullscreen.ts`, small and free of Firebase. An export alone puts nothing
   into `main` (esbuild drops what no start file imports), and the same module
   behind another entry is the same module, so `providedIn: 'root'` keeps one
   instance. Reason: no new entry for five names; `/start` is "what the app
   needs outside the game's route", which the legal pages are. If the
   `initial` budget moves, a small entry of their own is the fallback.
3. **Lint guard.** The `.oxlintrc.json` override that bans the lib's index for
   the app's start files also names `src/app/{legal,privacy,impressum}/*.ts`
   (specs included: the privacy spec takes `GameAds` and `AdNetworkName` from
   `/start` too, so they test the same module the page injects).
4. **Build guard.** A check beside `check-lazy-admin.mjs`,
   `tools/bacteria-game/check-light-legal-pages.mjs`, run by the app's
   production `build` after the two checks there: for each legal page source
   it finds the chunk whose source map lists it, follows its static imports
   (`importedScripts` of `tools/build-checks/eager-sources.mjs`) and fails
   when one of them holds the game's component
   (`libs/features/lazy/bacteria-game/src/lib/bacteria-game.component.ts`),
   `@firebase/firestore` or `@firebase/auth`. It exits 2 when a page's chunk
   is not found, so a renamed file cannot pass it unseen. Reason: lint sees
   only direct imports; a later export added to `/start` that drags the game
   or Firebase in would pass lint and still load them on the legal pages.
   Its spec runs on `dist-fixture.mjs` folders (`npx nx test tools`).

## Acceptance

1. No file under `src/app/legal`, `privacy` or `impressum` of
   `bacteria-game-remote` imports `@wolsok/feat-lazy-bac-game`; lint fails on
   one that does.
2. In the production build the chunks of `/privacy` and `/impressum` import
   neither the game's chunk nor Firestore statically; the new check passes on
   the build and fails on a fixture that does.
3. The budgets of `bacteria-game-remote` pass unchanged.
4. Both pages still render standalone and from the game's footer; the privacy
   page's consent and ad sections still work (its specs pass, and the pages
   are opened in the built app).

## Open questions

None.

## Outcome of the build (fallback of decision 2 taken)

Exporting the five names from `/start` grew the scripts loaded at start from
924 to 928 kB (19 to 23 scripts): `main` imports `/start`, and esbuild puts
every module it re-exports into a chunk `main` imports statically, whether a
start file uses the name or not. So they come from an entry of their own,
`@wolsok/feat-lazy-bac-game/legal` (`src/legal.ts`, a path alias like
`/start` and `/watch`, which have no `ng-package.json` of their own either),
which `main` never imports: the start stays at 924 kB, and the lint override
and its message name `/legal` for the legal pages.
