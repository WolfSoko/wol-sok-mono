# Bacteria Wars: the game's cloud client in a lib of its own

Issue: [#3218](https://github.com/WolfSoko/wol-sok-mono/issues/3218), tracked in [#2370](https://github.com/WolfSoko/wol-sok-mono/issues/2370). Follows the splits of [#3102](https://github.com/WolfSoko/wol-sok-mono/issues/3102) (rendering, sound) and [#3103](https://github.com/WolfSoko/wol-sok-mono/issues/3103) (the engine's `/cloud` entry).

The issue has two steps, each its own PR of this issue ("Part of #3218"):

- **Step 1 (this spec's build):** the cloud client (`src/lib/storage/`) and its fakes move into `feat-bacteria-cloud`; the admin takes the cloud and the engine directly; `admin-kit` keeps only what is really the game's.
- **Step 2 (its own spec and plan, after step 1 is deployed):** `I18nService` with the game's texts and `AvatarComponent` move to a game-kit lib, so the admin's edge to `feat-lazy-bacteria-game` disappears and `feature:admin` drops `feature:lazy`. This spec only records what step 1 leaves for it.

## Goal

`libs/features/lazy/bacteria-game/src/lib/storage/` (69 files, about 4.9k lines of source: the ports `game-*.ts`, the Firestore and Realtime Database adapters, the local fallbacks, `GameCloud`, `provideGameCloud`) imports nothing of the game but its own fakes in `src/testing/`. Make it a project, so that:

- the one-way dependency the folder already keeps becomes a graph edge Nx and the boundary rule check;
- a change to the cloud client reruns its own specs in its own project, and a change to the game's menus, HUD or network no longer reruns them;
- the admin depends on the cloud client and the engine directly, not through re-exports of the game lib.

No behaviour changes: the same documents are read and written, the same single `GameCloud` and Firebase app serve the game and the admin.

## Non-goals

- Changing a port, an adapter or what is stored.
- Step 2 (`I18nService`, the game's texts, `AvatarComponent`), and with it removing `feature:lazy` from `feature:admin` and the admin's edge to the game.
- Moving the fakes of game services (`fake-game-toggles`, which fakes `FeatureTogglesService`; `paired-transport`, `fake-online-match`, which fake the net) or the component helper `settle-until`.

## Decisions

1. **Name, place, alias.** `libs/features/bacteria-cloud`, project `feat-bacteria-cloud`, alias `@wolsok/feat-bacteria-cloud`, as the issue proposes and beside `bacteria-rendering` and `bacteria-sound`.
2. **Tag: a new `feature:game-cloud`, not `feature:game-kit`.** `feature:game-kit` bans `firebase`, `firebase/*`, `@firebase/*`, `firebase-admin` and `@angular/fire` (`bannedExternalImports` in `.oxlintrc.json`): the rendering and sound libs must stay free of Firebase, and the cloud client is exactly the Firebase layer. So the lib gets a tag of its own, `feature:game-cloud`, which may depend on `feat-shared`, `shared`, `utils` and `api` (the engine, `utils-json`, `utils-browser-storage`), bans `@ngrx/*` (the cloud uses none; the store stays the game's) and `firebase-admin`/`firebase-admin/*` (server only). `feature:lazy` and `feature:admin` gain `feature:game-cloud` (the apps keep reaching it through the game's entries, decision 6). Loosening `feature:game-kit` instead would let Firebase into the rendering and sound libs unseen.
3. **What moves.** Every file of `src/lib/storage/` (with its specs) into the new lib's `src/lib/`, flat, relative imports between them unchanged. From `src/testing/` the fakes of the cloud's ports and of the Firebase SDK, with their specs: `fake-callbacks`, `fake-firebase-sdk`, `fake-firebase-auth`, `fake-realtime-database`, `late-game-storage`, `fake-game-account`, `fake-game-cloud`, `fake-game-boards`, `fake-game-moderation`, `fake-game-ranked`, `fake-game-replays`, `fake-game-rooms`, `fake-game-social`. They import only the storage ports, the engine and each other, so they can move without pulling the game along. The game's remaining fakes import them from the new `/testing` entry.
4. **`settle-until` stays the game's.** It settles a `ComponentFixture`; the cloud's only use is the constant `SETTLE_LIMIT_MS` in `local-game-replays.spec.ts`, which takes a deadline of its own there.
5. **Entries.** The game's start and watch entries need the cloud's files to stay in the chunks they are in today (#3427, ADR 0011), so the lib has narrow entries besides its index, each a file under `src/` with its alias in `tsconfig.base.json`, as the game lib's own entries:
   - `@wolsok/feat-bacteria-cloud` (`src/index.ts`): the ports, `GameCloud`, and what the game and the admin import today, by name. It loads no Firebase SDK at import.
   - `@wolsok/feat-bacteria-cloud/provide` (`src/provide.ts`): `provideGameCloud`, the project's wiring, which imports AngularFire and the SDK statically (with `firebase-connection.ts`). In the index it would load the SDK in every spec importing any cloud name, and Jest cannot run it: the admin's `jest.config.cts` already maps the wiring to a stub, now by this entry's name.
   - `@wolsok/feat-bacteria-cloud/start` (`src/start.ts`): `gameFirebaseApp`, `CloudConnection`, `DeviceStorage` and the type `GameCloudOptions`; every game file the start loads (the install offer takes `DeviceStorage`) imports the cloud from here, since the index re-exports modules with engine code, which `check-stable-chunks.mjs` keeps out of the start. The game's `start.ts` re-exports them from here as today, `CloudConnection` included (its comment, #3427), so the app's start keeps taking the lib only through `@wolsok/feat-lazy-bac-game/start`.
   - `@wolsok/feat-bacteria-cloud/public-replays` (`src/public-replays.ts`): what `replays/public-replays.ts` of the watch entry takes from `storage/public-replays.ts` (engine only, no Firebase).
   - `@wolsok/feat-bacteria-cloud/testing` (`src/testing.ts`): the moved fakes, by name, for specs only (`wolsok/no-testing-import` keeps them out of production code).
6. **The game imports the aliases.** Every game file that imports `./storage/…` or `../storage/…` (54 non-spec files and their specs) imports the cloud's index, or `/start` or `/public-replays` where its entry demands it (below). The game's `index.ts` and `start.ts` keep re-exporting `provideGameCloud`, `gameFirebaseApp`, `GameCloudOptions` and `CloudConnection` from the new lib, so `bacteria-game-remote` changes nothing.
7. **The watch entry's lint override follows.** The `.oxlintrc.json` override for `watch.ts` and the replay viewer bans `**/storage/*` except `public-replays`; it bans `@wolsok/feat-bacteria-cloud` and every entry of it instead (`@wolsok/feat-bacteria-cloud/*`), allowing only `/public-replays`, so a later entry is banned too. The path `storage/public-replays.ts` leaves its `files` list (the file is the cloud lib's now, which never imports the game).
8. **`admin-kit` keeps only the game's own.** It exports `SPLASH_ID`, `I18nService`, the type `TranslationKey` and `AvatarComponent` (step 2's). The admin imports `provideGameCloud`, `GameCloud`, `FirebaseConnection`, `isOwnerToken`, `readToggles`, `commandEnvelope` and their types from `@wolsok/feat-bacteria-cloud`, and every engine name `admin-kit` passed through from `@wolsok/feat-shared-bacteria-engine` or its `/cloud` entry, which `feat-shared` already allows. The admin's specs take `provideFakeGameCloud` and the fake SDK and Auth from `@wolsok/feat-bacteria-cloud/testing`, and from the game's `/testing` only `gameTextsForSpecs` (step 2's too). The game's `testing.ts` drops the moved names, and `GAME_TEXTS`, which no spec outside the game imports.
9. **Project setup** copies `feat-bacteria-sound`'s: `@nx/angular:ng-packagr-lite` `build` (the game lib builds with ng-packagr-lite and reads every workspace lib it imports from that lib's build output, so the new lib needs one), inferred Jest `test` with `coverage: true` as the game's, `typecheck-specs`, zoneless `jest-preset-angular` setup, the same `tsconfig.*` (`src/testing/**` and `src/testing.ts` out of `tsconfig.lib.json`, in `tsconfig.spec.json`), a `package.json` with the peer dependencies its sources import (`@angular/core`, `@angular/fire`, `firebase`, `rxjs`, `@wolsok/feat-shared-bacteria-engine`, `@wolsok/utils-browser-storage`, `@wolsok/utils-json`), `sideEffects: false`, MIT, a `README.md` and a `CLAUDE.md`. It has no components, so no selector prefix goes into `eslint.config.mjs`. The game lib's `package.json` drops a peer dependency only where no game file imports it any more.
10. **Federation.** `@wolsok/feat-bacteria-cloud` and its entries are skipped in `tools/federation/workspace-federation.js` with the game lib, as CLAUDE.md's "Native Federation" requires: no federated app imports it.
11. **Single instance.** `GameCloud` and `CloudConnection` stay `providedIn: 'root'` services and `gameFirebaseApp` the one named app; moving their files changes no provider. The game, the admin and the remote take them from the same lib sources, so a second copy could only come from two entries bundling the same file in two chunks, which esbuild does not do; the production build's checks below confirm it.
12. **Docs.** CLAUDE.md: "Native Federation" (the skip list, the admin's sentence on `admin-kit`), "Cloud Functions" (`commandEnvelope` lives in `feat-bacteria-cloud`'s `command-envelope.ts`, the admin takes it from there), "Dependency Constraints" (the new tag). The game lib's `CLAUDE.md` keeps its persistence section, which also covers the game's services around the ports (sign-in, guest notice, settings), and says, as it does for `gl/` and `arena/`, that its `storage/` paths are the new lib's `src/lib/`; its `README.md` points to the new lib. The new lib's `CLAUDE.md` holds its own rules (entries, tag, no game imports, fakes) and points to that section. `docs/architecture/README.md` regenerated (`npm run arch:diagrams`).

## Acceptance

1. `libs/features/lazy/bacteria-game/src/lib/storage/` is gone; `libs/features/bacteria-cloud` holds its files and the moved fakes, and its specs pass in `feat-bacteria-cloud:test`.
2. `feat-bacteria-cloud` imports nothing from `feat-lazy-bacteria-game` or `feat-lazy-bacteria-wars-admin` (boundary lint green; `nx graph`: no edge from it to either).
3. `admin-kit.ts` has no engine pass-through re-exports and no cloud exports: only `SPLASH_ID`, `I18nService`, `TranslationKey`, `AvatarComponent`.
4. A change only to `libs/features/lazy/bacteria-game/src/lib/menu/**` does not make `feat-bacteria-cloud` affected (`nx show projects --affected --files=<a menu file>`).
5. `nx run-many -t test,typecheck-specs,lint,lint-templates,build` green for `feat-bacteria-cloud`, `feat-lazy-bacteria-game`, `feat-lazy-bacteria-wars-admin` and `bacteria-game-remote`; `nx test tools` green.
6. `bacteria-game-remote`'s production build passes its budgets and its checks: `check-lazy-admin.mjs`, `check-stable-chunks.mjs`, `check-light-legal-pages.mjs`.
7. The game runs standalone with its cloud (`bacteria-game-remote` e2e against the emulators, at least the cloud-save and admin specs).
8. `federation-shared-singletons:test` green.
9. One cloud: in the standalone game (the shell links the game in a new tab since #3368 and loads it no more), the game and `/admin` start one named Firebase app (`gameFirebaseApp`) and one `GameCloud`; no second provider of either appears in the moved code.
10. `docs/architecture/README.md` regenerated, showing the new project with no cycle and no tag violation.
11. Left for step 2 and checked there: no edge `feat-lazy-bacteria-wars-admin` → `feat-lazy-bacteria-game`, and `.oxlintrc.json` no longer allows `feature:admin` → `feature:lazy`.

## Open questions

- None blocking. Whether step 2's lib is a new `feat-bacteria-game-kit` or an existing game-kit lib is decided in step 2's spec.
