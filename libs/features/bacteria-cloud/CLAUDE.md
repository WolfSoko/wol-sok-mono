# Bacteria Wars cloud client

Rules for working on `libs/features/bacteria-cloud`, on top of the repo's
`CLAUDE.md`.

The game's persistence and its meeting points (the ports `game-*.ts`, their
Firestore, Realtime Database and Remote Config adapters, the local fallbacks
without a project, `GameCloud` and `provideGameCloud`), split out of
`feat-lazy-bacteria-game` (#3218), where it was `src/lib/storage/`. How the
ports work, what each adapter stores and the specs' fake SDK are described in
the game lib's `CLAUDE.md` ("Persistence: local storage or Firebase, behind
ports"): its `storage/` paths are this lib's `src/lib/`.

- **Tag `feature:game-cloud`.** It depends on the engine (only through its
  `/cloud` and `/guards` entries and its main entry, as before), the
  browser-storage and JSON utils, Angular, `@angular/fire` and Firebase; it
  bans NgRx and `firebase-admin`. It imports nothing of the game or the admin
  (`feature:lazy` and `feature:admin` may use it, never the reverse).
  `feature:game-kit` would not do: it bans Firebase, which the rendering and
  sound libs must stay free of.
- **Entries.** Each is a file in `src/` with its alias in `tsconfig.base.json`
  and, where a built lib imports it, an `ng-package.json` folder of its own
  (`start/`, `provide/`, `public-replays/`), since the game builds with
  ng-packagr-lite from this lib's build output. All of them are skipped in
  `tools/federation/workspace-federation.js`.
  - `@wolsok/feat-bacteria-cloud` (`src/index.ts`): the ports, `GameCloud` and
    the helpers, by name. It loads no Firebase SDK at import: only
    `firebase-connection.ts` imports `firebase/*` and `@angular/fire/*` at
    runtime, only `provide-game-cloud.ts` imports that file, and only
    `/provide` exports it; every other file takes their types.
  - `/provide` (`src/provide.ts`): `provideGameCloud`, for the game's route
    and the admin's. Jest cannot run the SDK, so the admin's `jest.config.cts`
    maps this entry to a stub.
  - `/start` (`src/start.ts`): what the game's start loads (`gameFirebaseApp`,
    `CloudConnection`, `DeviceStorage`, the type `GameCloudOptions`). A game
    file the start loads takes the cloud only from here: the main entry
    re-exports modules with engine code, and `check-stable-chunks.mjs` fails
    the remote's production build when the start holds any (#3427).
  - `/public-replays` (`src/public-replays.ts`): the watch entry's reader of
    a public replay (ADR 0011); an override in `.oxlintrc.json` keeps it and
    its file free of Firebase and of the lib's other files.
  - `/testing` (`src/testing.ts`): the fake Firebase SDK (`FakeFirebase`, its
    Auth users and Realtime Database) and the fakes of the ports, for specs
    only (`wolsok/no-testing-import`). The game's own fakes that use them
    (`fake-game-toggles.ts`, `paired-transport.ts`) stay in the game.
- A name the game or the admin needs goes into the entry it is loaded from,
  by name; nothing outside this lib imports a path inside it.
- Specs run here (`npx nx test feat-bacteria-cloud`); `src/test-setup.ts`
  adds the compression streams and text codecs the replays are packed with.
