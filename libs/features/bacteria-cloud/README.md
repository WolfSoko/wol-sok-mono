# feat-bacteria-cloud

The cloud client of Bacteria Wars, split out of `feat-lazy-bacteria-game`
(#3218): the ports the game stores and meets through (`GameStorage`,
`GameAccount`, `GameRooms`, `GameSocial`, `GameBoards`, `GameReplays`,
`GameModeration`, `GameRanked`, `GameRelay`, `GamePlayGames`, `GameToggles`),
their Firestore, Realtime Database and Remote Config adapters, the local
fallbacks without a project, and `GameCloud` with `provideGameCloud`, which
pick one or the other.

It depends only on `@wolsok/feat-shared-bacteria-engine` (the documents'
shapes from its `/cloud` entry, the guards from `/guards`, replays and
profiles from its main entry), the browser-storage and JSON utils,
Angular, `@angular/fire` and Firebase (tag `feature:game-cloud`). It imports
nothing of the game or the admin, which both take it as:

- `@wolsok/feat-bacteria-cloud` (`src/index.ts`): the ports, the adapters'
  helpers and `GameCloud`, without loading the Firebase SDK;
- `@wolsok/feat-bacteria-cloud/provide` (`src/provide.ts`): `provideGameCloud`,
  the AngularFire wiring, for the game's route and the admin's;
- `@wolsok/feat-bacteria-cloud/start` (`src/start.ts`): what the game's start
  takes (`gameFirebaseApp`, `CloudConnection`, `DeviceStorage`, the type
  `GameCloudOptions`), nothing that reaches the backends or the engine;
- `@wolsok/feat-bacteria-cloud/public-replays` (`src/public-replays.ts`): the
  public replay parser of the watch entry, engine only;
- `@wolsok/feat-bacteria-cloud/testing` (`src/testing.ts`): the fake Firebase
  SDK and the fakes of the ports, for specs only.

See `CLAUDE.md` for how the persistence works.
