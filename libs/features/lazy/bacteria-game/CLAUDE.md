# Bacteria game

Rules for working on `libs/features/lazy/bacteria-game`, on top of the repo's
`CLAUDE.md`.

The engine (the match, its simulation, replays, levels, progress and the
English texts it renders itself) is the lib `feat-shared-bacteria-engine`
(`libs/features/bacteria-engine`, see its `CLAUDE.md`). Paths below that
start with `state/` are in that lib unless they name one of the five
Angular files that stay here (`game-state.service.ts`, `game.states.ts`,
`match-recorder.ts`, `player.service.ts`, `player.store.ts`), `match-rules.ts`,
`match-countdown.ts` or `online-play.ts`. The game imports the engine only
through `@wolsok/feat-shared-bacteria-engine` and its entries (`/cloud`, and
`/gpu` in specs and the bench).

The arena rendering and the GPU simulation (`gl/`, `arena/`, `player-color.ts`,
`reduced-motion.ts`, the GPU cross-check in `gpu-crosscheck/`) are the lib
`feat-bacteria-rendering` (`libs/features/bacteria-rendering`, #3102); paths
below starting with `gl/` or `arena/` are in its `src/lib/`. It imports
nothing of the game, and the game takes it only through
`@wolsok/feat-bacteria-rendering`. The services that tie the GPU choice to the
game's device storage and analytics, `GpuSelfTestService` and
`SimulationOverrideService`, stay here in `gpu-choice/`, with
`simulation-check.ts`, whose lines are the game's settings texts.

The sound (the Web Audio synth, the level and menu music, the step
scheduler) is the lib `feat-bacteria-sound` (`libs/features/bacteria-sound`,
#3102), taken through `@wolsok/feat-bacteria-sound`. It reads the sound
settings through its port `SoundSettings`; `sound/game-sound.service.ts`
here is the root `GameSoundService`, a `GameSound` over the device settings
(`soundSettingsOf`).

## Persistence: local storage or Firebase, behind ports

The ports and their adapters are the lib `feat-bacteria-cloud`
(`libs/features/bacteria-cloud`, #3218, see its `CLAUDE.md`); paths below
starting with `storage/` or naming a file of `src/lib/storage/` are in its
`src/lib/`, and the fakes of the cloud and the Firebase SDK
(`fake-firebase-sdk.ts`, `fake-game-*.ts` but `fake-game-toggles.ts`,
`late-game-storage.ts`) in its `src/testing/`. The game takes it through
`@wolsok/feat-bacteria-cloud` (its route's `provideGameCloud` through
`/provide`, the start through `/start`, the watch entry through
`/public-replays`, specs the fakes through `/testing`); it imports nothing of
the game.

The game keeps the player's progress (medallions, campaign, XP, achievements,
totals) in its own Firebase project once one is configured, and in local
storage until then. Settings stay with the device either way.

- Everything the game stores goes through a port in `src/lib/storage/`.
  Nothing else touches `localStorage`, `sessionStorage`, IndexedDB or Firebase
  directly.
  - `GameStorage` is the player's storage and follows their account:
    `FirestoreGameStorage` with a project, `LocalGameStorage` without.
  - `DeviceStorage` is this device's storage, always `LocalGameStorage`. The
    settings (`GameSettingsService`) live there, so sound, controls and
    graphics stay per device whoever signs in. Each device setting is one
    entry of `SETTINGS` (`settings/setting-table.ts`: default, `parse` of
    the stored value, `normalize`, `reported`), read and changed through
    `value(key)`, `set(key, v)` and `preview(key, v)`; `DeviceSettings`
    restores, keeps and stores all of them alike, `StoredMatchSetup` the
    match setup beside them. A new setting is a new entry (and a sample
    in `device-settings.spec.ts`), no new signal or setter.
  - `GameAccount` says who plays (`FirebaseGameAccount`, or `DeviceAccount`
    without a project) and signs in and out. Its `owner` (the admin claim,
    a verified email and a Google sign-in in the current token) only shows
    the main menu's way to `/admin` on the game's own site.
- The project is named with `provideGameCloud(environment.gameCloud)` in the
  providers of the app's game route (`game.routes.ts`), not in its app
  config: the app's other pages load no game cloud (only the statistics,
  with the player's saved consent, start Firebase Analytics on every page). The game's services sit in the root
  injector and would not see a provider on that route, so `GameStorage` and
  `GameAccount` ask the root `GameCloud`, which the route's initializer sets
  before the game starts. `gameCloud: null` keeps everything local.
- Firebase comes through AngularFire (`@angular/fire`): `provideGameCloud`
  provides the game's own named app (`bacteria-wars`; the name stays, since
  the sign-in and the offline cache are stored under it), Auth and
  Firestore on that route. The backends call the Firebase SDK itself on the injected
  instances, not AngularFire's wrapped functions: the app is zoneless, where
  the wrapping only adds pending tasks (a write held offline keeps the app
  from turning stable), and it wraps every function argument as a callback,
  which breaks the popup resolver class.
- Online matches meet through the `GameRooms` port (`storage/game-rooms.ts`,
  `FirestoreGameRooms`), asked of `GameCloud.rooms()` - null without a
  project. The match itself goes device to device (`net/`), never through
  Firestore. Once the link opened, the host swaps the room for its stub
  (`OpenRoom.take`, ADR 0011), which the functions bind an online replay's
  players to: without it every online upload is refused. Only a room
  nobody joined is deleted (`close`). `OnlineMatchService` reaches the
  other device through the `PeerTransport` port (`net/peer-transport.ts`,
  token `PEER_TRANSPORT`): `WebRtcTransport` (`net/peer-link.ts`) in the
  game, `pairedTransport()` with `FakeGameRooms` (`src/testing/`) in specs,
  where two real services play the protocol against each other. Specs of
  what uses the online match provide `FakeOnlineMatch` (`src/testing/`).
  Both sides connect through the TURN relay too (ADR 0020): before the
  offer and the answer `OnlineMatchService` asks `GameCloud.relay()`
  (`GameRelay`, `storage/game-relay.ts`; `FirestoreGameRelay` reads the
  shared credentials the functions keep in `relay/turn`, waits 2 s at
  most and keeps them while they last more than 20 minutes) and hands the
  servers to the transport (`offer(relay)`, `answer(offer, relay)`, a
  `Relay`: the servers now and `fresh()` for later). No credentials means
  no relay, never a failed match. A relayed connection dies once its
  credentials expired, so `PeerLink` makes a second negotiated channel,
  `signal` (id 1; the game's is id 0), on which `RelayRenewal`
  (`net/relay-renewal.ts`) restarts ICE with fresh credentials every 15
  minutes, offered by the host only. Keep the game's messages off it.
- Profiles, friends, challenges and the matchmaking queue go through the
  `GameSocial` port (`storage/game-social.ts`, `FirestoreGameSocial`), the
  online status through `GamePresence` (`RtdbGamePresence`, the Realtime
  Database) - `GameCloud.social()` and `.presence()`, null without a
  project or its database. `SocialService` is the one place the game reads
  them from; specs use `FakeGameSocial` and `FakeGamePresence`
  (`src/testing/`). It watches a friend's status only while the
  friendship is mutual: the status becomes readable by friends only (ADR
  0012, owner's decision of 2026-10-26), a refused read ends the Realtime
  Database listener, so `RtdbGamePresence.watch` listens again a few
  times (the functions write the reader mirror a few seconds late). A new
  status read follows the same rule.
- The leaderboards (ADR 0012) are read through the `GameBoards` port
  (`storage/game-boards.ts`, `FirestoreGameBoards`), asked of
  `GameCloud.boards()` - null without a project - and only by
  `BoardsService` (`boards/`). The functions write every board; the game
  only reads: the top document live, pages of `entries` (`status in`
  `VISIBLE_STATUSES`, ordered `sort` desc, `atHour` asc, the document id,
  as the one entries index and the rules want; a new query goes into
  `GAME_QUERIES` in `apps/bacteria-game-remote/src/firestore-indexes.spec.ts`),
  and the player's own row from `boardMembers/{uid}`: `boards` says which
  boards they are on (the entry ids exist for every kind at once), a
  refused `get` of their entry reads as hidden, a missing one (the rules
  let it through as not found) as no counted result yet, and a position
  below the top 50 is one `count()`. An own row
  the owner hides says it is hidden, never that it does not count (ADR
  0012, owner's decision of 2026-10-25). Specs use `FakeGameBoards` and
  its `topRowsOf` (`src/testing/`). The main menu shows the screen with the
  cloud while the `leaderboards` toggle is on.
- The match on the board is recorded by `MatchRecorder`
  (`state/match-recorder.ts`): `GameStateService` calls `begin` with the
  plan and how the match records as its colonies spawn, the engine samples
  through `sample`, and `finish` scores the replay, sets `lastRecording`
  (what the replay screens read) and submits it. It reads the engine only
  through the `MatchTape` port, which `PlayerService` fills, so its specs
  play a `MatchEngine` instead of the whole service. The settings hand it
  the replay preferences (`setPrefs`, from `syncReplayPrefs` only).
- Recorded matches (ADR 0011) go through the `GameReplays` port
  (`storage/game-replays.ts`), asked of `GameCloud.replays()`:
  `FirestoreGameReplays` once the project takes them
  (`GameCloudOptions.replays`, on in the remote's production and emulator
  environments), else `LocalGameReplays` on this device (the newest 20);
  `cloud` tells which. The client never writes `replays`: it writes
  `replaySubmissions` and `replayCommands`, which the functions carry out,
  and reads its own replays back (`listMine`, one query in `GAME_QUERIES`).
  `listingOf` reads the functions' fields of `replays/{id}` - the seat from
  `seats` (online, host 0), `rankedReason` (`ARRIVAL_REASONS`,
  `ONLINE_REASONS` in `state/replay/replay-reasons.ts`, exported by the engine,
  where the functions take their reason types from),
  `galleryOut`, `publicId` - and leaves out what it does not know. A new
  reason needs its text in the `replay.reasons` area (a `satisfies` there
  fails to compile without it). In the cloud
  `remove` ("Keep out of the gallery") keeps a match out of the gallery
  and deletes nothing; "Delete" sends `forget` (ADR 0012, owner's
  decision of 2026-10-26): the functions take the player out of the
  replay (`players`, seats) and its public copies, so it leaves
  `listMine`, while the replay stays anonymised for the statistics.
  `FirestoreGameReplays` sends it while a ban holds, as the rules allow;
  it answers `ranking` while the boards may still rank the match (the
  screen says it can be deleted later) and `not-found` for one that no
  longer names the player (read as deleted). On this device both delete
  for real. "Delete" takes two taps, like the HUD's "Give up", both
  through `armedTap` (`armed-tap.ts`): the first arms that match's button
  for `ARMED_MS` (3 s), the second deletes; the button stays the same
  element, so keyboard focus stays on it. The privacy page (`apps/bacteria-game-remote/src/app/privacy`)
  says what each does: keep it in step. "My matches" (`replays/my-matches.component.ts`)
  and the match just played (`replay-screen.component.ts`) are stage
  screens; specs use `FakeGameReplays` (`cloud`, `change` and
  `forgetAnswer`).
- The result screen's replay note (`replays/replay-note.component.ts`)
  says once per device, after the first match against the computer the
  cloud saved (not online, not ranked), that such matches are saved and
  that Settings -> Matches turns it off (owner's decision of 2026-10-26:
  recording stays on by default). The device setting
  `recordingHintShown` keeps it shown; the note decides only once
  `GameSettingsService.loaded` says the stored settings are read.
- A local match against the computer is recorded on every simulation
  resolution (owner's decision of 2026-10-26) and goes to `GameReplays` on
  every one of them too (owner's decision of 2026-10-31): the stored parse
  takes any grid of the level (`simGridOf`, `state/replay/replay.ts`), an online
  or ranked match only the online grid. On the online grid a recorded
  match plays a ruleset (`recordedSeats` in `PlayerService.init`: `cpu`
  where the device would pick the float GPU); on another grid it plays
  what the device picks unrecorded, and a float GPU match leaves no
  recording - recording never moves a match off the GPU there. The viewer
  lays a replay out on its own grid (`simResolutionOf`,
  the engine's `state/simulation/arena-size.ts`); the functions scale a re-run's expected cost by
  the arena's cells (`expectedRerunMs`) and count the level statistics
  per grid (`levelStatsKey`, `simGridOf` from the engine lib).
- Ranked daily attempts and endless runs (ADR 0012) are declared through
  the `GameRanked` port (`storage/game-ranked.ts`, `FirestoreGameRanked`),
  asked of `GameCloud.ranked()` - null without a project - and only by
  `RankedService` (`ranked/`). A declaration is a transaction (it fails
  offline instead of waiting in the cache) that writes
  `{ at: serverTimestamp(), expireAt }` and nothing else - what the rules'
  `isDeclaration` wants - then reads `at` back with `getDocFromServer`,
  3 s in all (`DECLARE_TIMEOUT_MS`; past it one more read from the server
  takes a declaration that committed late), `at` floored to whole ms
  (`millisOf`, `storage/firestore-values.ts`) as the server reads it; the
  seed is `attemptSeed(uid, id, at)`, the match `rankedPlan` on the online
  grid, on the level of the attempt's own day, `gpu-int`, no restart and
  no pause (the deadline runs from the declaration; the HUD's "Give up",
  two taps, is its way out), uploaded whatever the
  recording settings say, with the attempt in the header and the
  submission. Ranked play is offered by
  the owner's toggles (`rankedDaily`, `rankedEndless`: off hides the
  switch) on a device whose GPU passed the self-test and has the integer
  passes (`deviceReady`), to a signed-in player no ban holds; the
  player's choice is the device setting `ranked`. The store's `next`
  holds the start's outcome in its `daily` and `endless` variants
  (`ranked`, read as `matchRules().ranked`): the declared match
  (`matchRules().rankedMatch`) and what the result screen says of it
  (`note`, ids, texts in `boards.ranked`).
  Specs use `FakeGameRanked`.
- The owner's moderation reaches the player through the `GameModeration`
  port (`storage/game-moderation.ts`, `FirestoreGameModeration`), asked
  of `GameCloud.moderation()` and read by `ModerationService`
  (`moderation/`): `bans/{uid}` live with its Realtime Database mirror
  (either holding is a ban, ended by itself at `until`) and
  `players/{uid}/notices`, deleted when dismissed. A ban takes away what
  the rules' `notBanned()` refuses: `FirestoreGameStorage` holds the
  player's writes until it ends (as offline), `FirestoreGameReplays`
  sends nothing, `SocialService` writes nothing and takes the status
  back, matchmaking stops, the lobby, profile editor and friends shut,
  ranked play is refused. A new client write path follows the ban too.
  Specs use `FakeGameModeration`.
- Specs provide the game cloud with `provideFakeGameCloud({ … })`
  (`src/testing/fake-game-cloud.ts`): a `GameCloud` without a project,
  every backend left out null (or on this device), never a hand-built
  object.
- The replay viewer (`replays/replay-viewer.component.ts`) plays a
  `ReplayScene` (`replay-scene.ts`) on an `ArenaViewComponent` by itself
  (its frames drawn by `arenaContent`, `arena/arena-content.ts`, like the
  game's):
  its own `MatchEngine` from `replayEngine` (`state/replay/replay.ts`, beside
  `canPlayBack` and `playReplay`, which the engine's `replayVerdict`,
  the functions' verification, builds on: keep their signatures; which
  parsed replays play back, and why not, is `playbackRefusal` alone, which
  `canPlayBack` and `replayVerdict` ask), nothing of the game's state. A
  `gpu-int` replay plays on the viewer's own GL painter (the third
  argument of `replayEngine`) where its renderer is the host's `gpu`
  (`GpuSelfTestService.trustedRenderer`: "My matches" and the match just
  played; `/watch` takes it from `WatchGpu` (`replays/watch-gpu.ts`,
  #3059): the game's stored verdict, read from local storage through
  `@wolsok/utils-browser-storage`, or the self-test run there on idle and
  stored the same way; the record's shape and rules are
  `gl/stored-self-test.ts`, shared with `GpuSelfTestService`). The viewer
  shows whether the war runs on the GPU or the CPU (`data-testid="engine"`).
  `ReplayScene.useGpu` moves the war between the GPU and the CPU where it
  was: onto the painter once it is there, off it before its context goes;
  a GPU that fails to set up falls back to `intSimulation` and is not
  asked again.
  The timeline and the 10 s buttons seek (`ReplayScene.seek`): the war only
  plays forwards, so back restarts it, and the frames after a seek play on
  to its tick within `SEEK_FRAME_MS` each, the view running while paused.
  The viewer is a video player: it fills the box it is given (the stage's
  screen, the `/watch` page), fits the arena into it by width and height,
  and lays its controls over the arena, which hide a few seconds into
  playback (`CHROME_HIDE_MS`); the controls, the keys and the fullscreen
  (on its own element) are listed in the component's JSDoc. The match just
  played and "My matches" show it alone on the screen (`:host.playing`,
  `screen.player`), the list or the header only while nothing plays.
  Specs draw with `recordingPainters` and play `recordedReplay` (`src/testing/`).
- `/watch/{publicId}` (the app's `app.routes.ts`, outside the game's route
  with the cloud) loads `WatchPageComponent` from the narrow entry
  `@wolsok/feat-lazy-bac-game/watch` (`src/watch.ts`). Keep that entry free of the stage, the
  storage backends and Firebase: it reaches the public replay through
  `loadPublicReplay` (`storage/public-replays.ts`, plain `fetch` of
  `/replays/{id}/replay.json`, base64 `bytes`), nothing else. An oxlint
  override in `.oxlintrc.json` guards the imports of the files it pulls
  in; a new one goes into its `files`.
- The profile's `publicName`, `boardOptOut` and `galleryOptOut` (all off
  by default) are saved by `FirestoreGameSocial.saveProfile` with
  `mergeFields`: only the fields the player changed (a first profile
  whole), each whole (an avatar must not merge into the last one), and
  nothing else touched. The editor's switches and save wait for
  `SocialService.profileLoaded`: the stored profile read, or the server's
  word that there is none (`watchProfile` holds back a miss only the cache
  tells), so the defaults shown meanwhile never overwrite stored flags.
- The owner's feature toggles (ADR 0012) come through the `GameToggles`
  port (`storage/game-toggles.ts`): `RemoteConfigGameToggles` with a
  project, `NoGameToggles` (`{}`, the defaults) without, asked of
  `GameCloud.toggles()`, which starts no other backend. The game reads them
  from `FeatureTogglesService.toggles` only: `FEATURE_TOGGLES` at first,
  merged with what Remote Config says once it answered. The game asks
  (`FeatureTogglesService.start()`) after its first render, so Remote
  Config stays off the start. Each toggle has a state, `off`, `admin` or
  `on` (#3194): the port gives states, `FeatureTogglesService.states` keeps
  them and `toggles` resolves them with `GameAccount.owner` (`admin` is on
  for the owner only), so every reader still takes a boolean. A feature
  that must not change midway reads
  its toggle as it starts (the simulation per match). Specs use
  `provideGameToggles` (`src/testing/fake-game-toggles.ts`), with states.
- Remote Config is reached only through `FirebaseConnection.remoteConfig()`
  in `firebase-connection.ts`: the SDK is imported on demand there (off the
  start), set up once on the game's named app, fetched at most hourly and
  activated; null against the emulators or where it is unsupported, and it
  never rejects: it is the one place that catches Remote Config's errors
  and keeps its answer, so the callers neither catch nor cache. A parameter
  whose source is `static` counts as unset.
- Only `firebase-connection.ts` imports Firebase at runtime, and only
  `provide-game-cloud.ts` imports that file; the rest takes types only, so
  the specs never load the SDK.
- The specs of the Firebase adapters (`firestore-game-*.spec.ts`,
  `rtdb-game-presence.spec.ts`, `firebase-game-account.spec.ts`, and the
  admin lib's, through `@wolsok/feat-bacteria-cloud/testing`) run on
  `FakeFirebase` (`src/testing/fake-firebase-sdk.ts`), the one fake of the
  SDK surface `FirebaseConnection` hands them. Firestore: documents by
  path, auto ids (`doc(collection)`, `addDoc`), the server's time as a
  `FakeTimestamp`, evaluated queries, live listeners, batches,
  transactions, refused paths and the network's switches (`offline`,
  `hanging`, `lateCommit`, `hangingReads`). Its parts of their own:
  `realtime` (`fake-realtime-database.ts`: values by exact path,
  refusals as `rtdb:<path>`, writes, `onDisconnect` and `disconnect()`)
  and `auth` (`fake-firebase-auth.ts`: `become`, `newToken`, guests,
  tokens, the popups as jest mocks). A spec keeps only its scenario; what
  the fake lacks goes into it, not into a fake of the spec's own. The
  rules emulator suite stays the check of the rules.
- The release pipeline deploys `apps/bacteria-game-remote/firestore.rules`
  and `firestore.indexes.json` beside it, which holds the rooms' TTL policy
  (`bacteria-game-remote:deploy`, config `firebase.bacteria-game-remote.json`).
- Treat the ports as asynchronous, even though local storage answers at once:
  - `watch` may emit later than the subscription, and again when another tab
    or device changes the value.
  - `write` is fire and forget; `update` resolves true once its change is
    stored and false once dropped (never rejecting), which callers may
    ignore (`void`).
  - Services keep their state in signals, and the game never waits on storage
    during a match.
- Stored values are JSON-plain data with a parser per key (`parseProgress`,
  for example). The parser keeps whatever it can read and drops the rest, so
  a damaged or older entry never throws. Firestore holds each value as a JSON
  string, `players/{uid}/storage/{key}` = `{ json, updatedAt, applied? }`, `applied`
  being the ids of the last 20 changes made once (`UpdateOptions.once`,
  `APPLIED_LIMIT`), which every write path must keep (`update` carries it
  over, `write` merges, and the rules refuse a write that drops it); the rules in
  `apps/bacteria-game-remote/firestore.rules` let only that player read and
  write it.
- Data that more than one tab or device writes, such as progress, goes
  through `update`, applied to the latest stored value:
  - Medallions and achievements merge in a way that can only gain: a better
    medallion is kept, never a worse one, and an achievement keeps its
    earliest day. Such a change comes to the same however late or often a
    backend applies it.
  - Counts (the lifetime totals) are added to the stored value, never taken
    from memory, which misses what the storage has not told yet. An adding
    change must land exactly once, so `FirestoreGameStorage` runs `update` as
    a transaction, queued per key. Offline, the change waits to be online and
    runs then. The queue lives in memory, and a transaction never reaches
    Firestore's persistent cache: a change not committed when the page
    closes is lost there, online too. So `playerDocument` keeps what the
    page held after each change in `DeviceStorage` under `<key>.unsaved`
    (`storage/unsaved-changes.ts`: an entry per page and player) until the
    change was stored (a dropped one stays), and the player's next start on the device merges what
    is left in and stores it (#2820). That is safe only because `merge` can
    only gain; a document whose changes cannot be merged that way must not
    go through `playerDocument`.
  - A guest's progress adopted into an account (`adopt`, which adds counts)
    cannot be merged so: `playerDocument` keeps it under `<key>.adoptions`
    by an adoption id until the cloud stored it (a dropped one stays), and
    the account's next start on the device lands what is left with
    `update(..., { once: id })`, which Firestore skips for an id it listed
    in `applied` (#3036).
- A late answer must not undo the player. A setting the storage does not
  hold and one the player changed before it answered keep their value. A
  match under way keeps its setup; the stored setup waits for the menu and is
  what gets written meanwhile.
- Backends skip writes that leave the stored value as it is, since every write
  to Firestore is billed. Services do not need to cache the stored value for
  that, but they should not call the port without a change either.
- Accounts: a visitor plays as a guest (an anonymous Firebase account) without
  asking. Signing in with Google links the guest, so the uid and the progress
  stay. A Google account that already played elsewhere takes over instead:
  `GameAccount.players` tells a switch with `adoptsGuest`, and
  `ProgressService` adds the guest's progress to the account once
  (`adoptProgress`). A Play-only account (the Android app's custom-token
  session, no provider) adopted so releases itself first
  (`storage/play-games-adoption.ts`, #3187): the switch then carries an
  `adoption` receipt whose id every `playerDocument` adopts under (an empty
  value too) and reports its landing to, and only once all landed does the
  account write `playGamesAdoptions`, which moves the Play Games link to the
  Google account; otherwise it stays `linked-elsewhere`. Any other switch
  (signing out starts a new guest) resets
  the service to the next player's progress. `playerDocument`
  (`storage/player-document.ts`) does that for a key: it follows `players`,
  starts over from `empty` on a switch, adopts the guest's value, moves the
  device's copy, tracks `loaded` and writes through `apply`. A service that
  keeps the player's data holds one (as `ProgressService` and
  `EvolutionService` do) and keeps only its merges and hooks; its spec
  tests the domain, not the switch.
- Guests are offered the Google sign-in in `guest/` (owner's decision of
  2026-10-26). `SignIn` is the one way every button signs in and out; it
  waits for `ProgressService.loaded`. The main menu has
  `AccountChipComponent` (sign in, or the player's picture to the profile)
  and the Lab Pass (`LabPassCardComponent`, #3175); `GuestSignInComponent`
  is the line on Friends, Leaderboards, My matches and, once per device
  after a success, the result screen. `GuestNotice` counts the days the game
  was opened on the device (`GUEST_NOTICE_KEY` in `DeviceStorage`) and says
  when the pass's card adds that an unused guest account goes after
  `GUEST_IDLE_DAYS` (keep it equal to the functions' constant): from the
  third day or at once after a pause of more than 30 days; "Later" puts the
  card away for two weeks. The install offer waits behind the card only
  while that note is due; otherwise the card waits behind the offer. The
  privacy page names what the device keeps.
- The Lab Pass (`guest/lab-pass.ts`, `LabPass`) is the sign-in made a quest:
  sign in, save a profile, write a motto, add a friend. Its steps follow
  from what the game knows (nothing of the pass is stored); complete, it
  grants the achievement `lab-member` through
  `ProgressService.grantAchievement`, the one achievement no match earns. A
  sign-in that brings no stored profile opens the profile, whose editor
  welcomes the player (`LabPass.welcoming`); one made on the profile itself
  is welcomed by the editor showing there, which takes `onboardingDue`.
  Either only on the screen of the sign-in: `PlayFlow` calls
  `LabPass.moveOn` whenever its panel changes, which drops a sign-in not
  judged yet.
- `playerIds` follows `players` from the same replaying subject, which keeps
  a switch before it tells anyone: a service that stores right as it hears of
  a switch stores for the next player. Between a sign-out and the next guest
  the player is null; the storage holds back what is stored meanwhile for
  that guest.
- The first cloud player adopts what this device kept in local storage
  under the document's key before the cloud (`playerDocument`), once: the
  copy is kept as an unsaved change first and then cleared, so a second
  page never adopts it too and a page closed before the cloud stored it
  lands it on the next visit (through `merge`, so never counted twice). A
  device that refuses the journal (storage full) sees the copy cleared all
  the same, and loses it if the page closes before the cloud stored it.
- Specs for a service that stores data also run it against `LateGameStorage`
  (`src/testing/`, kept out of the lib build), an asynchronous fake, so a
  service that depends on local storage answering synchronously fails a test.
  `FakeGameAccount` adds a player per storage and switches between them.
- Local development against the Firebase emulators:
  `nx run bacteria-game-remote:serve-emulator` (starts
  `firebase-emulators`, a `demo-` project, no credentials needed). The
  emulators use their own ports (`firebase.bacteria-game-remote.json`), apart
  from rollapolla's, which may run on the same Nx Cloud worker.
- E2E never touches the real project: Playwright serves `serve-e2e`, the
  production build with `environment.e2e.ts` (the emulators), in its own
  `dist/apps/bacteria-game-remote-e2e`, next to `firebase-emulators`. The
  Firestore emulator needs a JVM; the Nx Cloud workers install one
  (`.nx/workflows/workers.yml`). `e2e/cloud-save.spec.ts` covers the cloud:
  each test signs in to accounts of its own (`uniqueEmail`).

## Online matches: keep the engine deterministic

`OnlineSeatSync` (`net/online-seat-sync.ts`) keeps this device's seat in
step with the other one: it follows `OnlineMatchService.events$`, owns the
colour handshake (the guest offers its pick, the host makes the pair and
shares the setup), starts the match (`matchStart`) and hands its changes
to `GameStateService` as patches (`changes$`), which applies them and
ends the match when the connection goes.

`state/` imports nothing of `net/`, types and specs included (#3540): it
declares what it needs in `state/online-play.ts` (the port `OnlinePlay`,
`MatchLockstep`, `OnlineMatchRef`), and `OnlinePlayService`
(`net/online-play.service.ts`) implements it over `OnlineSeatSync` and
`RoomTally`. The stage connects the two with `GameStateService.playOnline`,
first in its constructor: the seat must hear of a connection before
`OnlineFlow` starts a match on it. A spec that plays online on
`GameStateService` without the stage makes that call itself.

Online matches run in lockstep (`net/lockstep.ts`, ADR 0009): both devices
play the same `MatchEngine` from the same seed and the same inputs. Anything
that changes what a tick does from those - a `Math.random`, the wall clock,
a frame delta, a value only one device has - desyncs every online match, as
it breaks replays. Inputs reach the engine only on the input grid
(`onGrid`, `STEER_STEPS`, `DRAG_STEPS`), and `NET_VERSION` follows
`BALANCE_VERSION`, so two devices with different balance tables refuse to
play each other.

## Balance: the lab and the ladder's computer (ADR 0016)

- Against the computer on the ladder and on generated levels the menus
  pass loadouts and `ladder: LADDER_VERSION` in the plan: the computer then
  plays its place on the difficulty curve (`state/match/difficulty-curve.ts`) and
  carries `computerLoadout` (`state/match/computer-opponent.ts`). Such a replay
  is version 4. A change to `SKILL`, `STRENGTH`, the bands or a rule only the ladder's
  profiles switch on (`attacksAtCap`, `pushesAfterCryo`) changes those matches,
  as does one to what the computer buys (its budget, a character, the gene
  or weapon costs it spends along): raise `LADDER_VERSION` and take the new
  fingerprints in `golden-match.spec.ts`. A plain match must not move (`BALANCE_VERSION`).
- The balance lab (`state/balance/`, runner `tools/bacteria-game/balance/`)
  plays the stand-in (`REFERENCE_PROFILE`) against that computer. A change
  to the balance, the levels, the bots or the curve re-checks it:
  `nx run feat-shared-bacteria-engine:balance-check` (short, against the
  committed `state/balance/balance-report.json`); a new baseline with
  `tsx --tsconfig tools/tsconfig.tools.json tools/bacteria-game/balance/run.ts full --update` (hours; nightly on
  GitHub, `.github/workflows/bacteria-balance.yml`).

## The deterministic simulation (ADR 0015)

- `GridWar` (`state/simulation/grid/grid-war.ts`) is the grid war's bookkeeping,
  alike on every processor: walls, zones, pellets, effects, the frame's
  uniforms and what a report means. Change it there, once. It runs over the
  `CellPasses` port (`state/simulation/grid/cell-passes.ts`), whose adapters only run
  the cell passes and render the report: `IntReferencePasses` (the
  integer passes on the CPU, built by the engine's `intSimulation`: it
  plays `IntSparseTick`, which visits only the cells holding a bacterium
  and lands on the states and reports of the TypeScript reference,
  `intReferenceTick` and `intReport`, as `int-sparse-tick.spec.ts` checks)
  and the game's `GpuCellPasses`
  (`gl/gpu-cell-passes.ts`) with `GpuIntRules` or `GpuFloatRules`
  (`gl/gpu-rules.ts`; built by `gpuSimulation`, `gl/gpu-simulation.ts`).
  What tells the integer GPU passes from the float ones lives in the rules
  only. Adapters read nothing of the war but what the calls hand them, and
  hand their reports back through the `ReportSink`; `grid-war.spec.ts`
  checks the bookkeeping on a stub port. The map, pellets, effects, moving
  walls and the tick's events are `ArenaFixtures`
  (`state/simulation/arena-fixtures.ts`), shared with `BacteriaSimulation`.
- A change to the integer passes, the report or the uniforms has to land in
  the shaders and in the reference alike, or the GPU cross-check fails.
  Then regenerate the goldens: `golden-gpu-int.json`, `golden-gpu-sim.json`
  and `SELF_TEST_GOLDEN`, bumping `GPU_SELF_TEST_VERSION`, so devices test
  again.
- `GpuCellPasses` runs its cell passes on the active area
  (`ActiveArea`, `gl/active-area.ts` of the rendering lib) in deterministic
  matches too (ADR 0015, step 10), and on the ticks a moving wall shoves
  bacteria (step 12): it must hold every cell a bacterium can reach since
  the report the area comes from, that report's own tick included, and the
  cells of the last `AREA_HISTORY` ticks. It is built from the report's
  blocks that hold a bacterium (`blockCounts`), not the colonies' boxes
  (step 13), and covered by a few rects, each a scissored draw a pass: a
  rect may take in cells the area lacks, never leave one of it out
  (`active-area.spec.ts` checks every cell), and a rect costs `RECT_COST`
  cells, so a small grid still gets a box or two. A change to how far a
  bacterium gets in a tick (a new pass that moves one, a longer escape)
  grows `recentReach` with it; the self-test and the cross-check's `roomy`
  and `shoved` scenarios play on the area (`shoved` with a wall that moves
  every tick) and catch one far too small, not one a tick short.
- Two rulesets (`Ruleset`, `state/simulation/simulation.ts`): `cpu`
  (`BacteriaSimulation`) and `gpu-int` (the integer passes: `gpuSimulation`
  with `deterministic`, or `intSimulation`). A simulation names what
  runs it by `Simulation.variant` (`cpu`, `cpu-int`, `gpu-int`,
  `gpu-float`), its ruleset is `rulesetOf(variant)`; the float GPU one has
  none (null) and is never recorded.
- Which simulation plays a ruleset, and what stands in when the GPU fails
  to start, is the engine's `SimulationProvider`
  (`state/simulation/simulation-provider.ts`, `createSimulationProvider`): a match asks
  `simulationFor('cpu' | 'gpu-int' | 'device')`; a GPU that fails to start
  or to be sized is let go of and the provider steps down for good (this
  match on `intSimulation` for `gpu-int`, on `BacteriaSimulation` for the
  device's own; later ones on the CPU, offering `cpu` only).
  `CPU_SIMULATIONS` is the default without a GPU; `PlayerService.useSimulations`
  and the engine's `replayRun` build theirs from the GPU adapter. Don't rebuild that
  choice or the fallback anywhere else.
- The game picks what the device plays with `chooseSimulation`
  (`gl/simulation-choice.ts`, `plays()`, `offers()` and the GPU adapter): with the owner's toggle
  `deterministicSimulation` on (default on since the owner's real-device
  check, `FEATURE_TOGGLES`; read as each match starts and in each online
  `hello`), the integer
  GPU passes on a GPU that passed `GpuSelfTestService`'s self-test on
  hardware (`gpuTrusted`, `gpu-choice/simulation-check.ts`), the `cpu` ruleset
  otherwise. A software renderer (SwiftShader, llvmpipe) passes the test
  but takes hundreds of ms a tick, so it plays `cpu`; CI has only
  SwiftShader, and its GPU e2e opts in with `?sim=gpu-int`. Switched off, the float GPU simulation would
  play as before ADR 0015. The owner's policy: a device without a passing GPU plays and offers only
  `cpu`; `intSimulation` replays and checks `gpu-int` matches, it does not
  play them live (except as the stand-in when the GPU fails to start in an
  online `gpu-int` match).
- A software renderer paints the arena with Canvas 2D, not WebGL2
  (`createArenaPainter`, asked of a throwaway context through
  `webGlRenderer`, `gl/renderer.ts`): there it draws two to three times
  as fast, with every pixel. Without a GL painter the war has no GPU
  either, so such a device plays `cpu` whatever the toggle says. Only the
  device override `gpu-int` keeps WebGL2 on it (`ArenaLayout.softwareWebGl`,
  part of the canvas key, so changing the override builds a fresh
  canvas): CI's GPU e2e runs that way on SwiftShader.
- Each `hello` also names the features the device understands beyond
  `NET_VERSION` (`f`, `NET_FEATURES` in `net/net-message.ts`): a released
  client drops a message kind it does not know and the hello fields it does
  not read, so a new message ships as a feature sent only where
  `OnlineMatchService.peerHas(feature)`, not as a `NET_VERSION` bump that
  parts the releases. The first is `room`: the guest's wish and ready in the
  online room (`GuestRoom`, `net/guest-room.ts`).
- Online, each `hello` names the rulesets the device offers
  (`PlayerService.rulesetOffers`) and the host's `start` the agreed one
  (`agreedRuleset`): `gpu-int` only if both offer it. An agreed `gpu-int`
  match plays on the GPU (`simulationFor('gpu-int')`) whatever the toggle
  says by the time it starts. Ranked attempts are
  `gpu-int` only: a stored replay with an attempt must be one (replay
  version 5, `GPU_INT_REPLAY_VERSION`; it may carry the ladder too). A
  ranked match plays the integer GPU passes whatever the toggle says
  (`PlayerService.init` with `ruleset: 'gpu-int'`, no lockstep), so it is
  offered only where the GPU is trusted (`RankedService.deviceReady`).
- The device's choice of simulation: "Simulation" (Auto, GPU, CPU) in
  the settings ("Screen"), or `?sim=gpu-int`, `?sim=cpu` or `?sim=auto`
  in the URL (`SimulationOverrideService`, kept in `DeviceStorage`). It
  changes what local matches play, also with the owner's
  `deterministicSimulation` off, never what the device offers online.
  The settings show the ruleset local matches play and the self-test's
  verdict (`gpu-choice/simulation-check.ts`).
- `?gldebug` (`gl-debug/`, #3174) is the GL diagnostic for a device whose
  arena draws wrong: for the page's session the HUD shows the frame
  breakdown, the WebGL renderer and the GL errors per pass, and "Save GL
  layers" downloads the painter's layers (trail, glow, each colony's cells
  and density, colours and alpha) as one PNG. Nothing is sent. The owner
  can also switch it on in Settings → Display (`glDebug`, shown and in force
  only while `GameAccount.owner()`, cleared on sign-out; `GlDebugService`),
  where no query can be typed, as in the Android app. The painter
  (`ArenaPainter.diagnose()`, `stop()`) and the GPU simulation then call
  `getError` after each pass (`gl/gl-diagnostics.ts`, `checkGl`), which
  stalls the GPU, so never while it is off. Both GL contexts render with
  dithering off (`useExactOutput`, `gl/gl-utils.ts`): the glow packs colony
  ids into an RGBA8 alpha. The colony and glow passes onto the kept trail
  draw a quad of their box (`PassKit.useBox`, `arena/gl/pass-kit.ts`), never
  a scissor, which Mali GPUs got wrong there.

## The fight fronts (#3349)

- Where one colony gains ground at a front, the arena shows it in its
  colour, the way it pushes readable without colour (`arena/front-fx.ts`,
  `FrontFx`). The player picks one of four looks in Settings → Display, the
  device setting `frontLook` (`FrontLook`): `surge` by default, the winner
  surging forward over a glow (the `surge` mark, a shape of its own in the
  WebGL shape shader, bowed crests on Canvas 2D, bigger the clearer it
  wins); `glow`, chevrons rimmed dark on that glow; `chevrons` without the
  glow; `sharp` with each chevron the `chevron` mark. The stage and the
  replay viewer hand it to the painter as
  `ArenaFrame.frontLook`; `/watch` shows the default. A front that stands
  still shows nothing; the orange fight glow of the GPU's effect texture
  stays as it is.
  Who wins where is `FrontTracker` (`arena/fronts.ts`): each colony's share
  of a block's bacteria, averaged quickly and slowly, from the block counts
  every simulation reports (`Simulation.blockCounts()`, in the order of the
  colonies), timed by the tick they carry, so a replay at 2x or 4x shows
  the same fronts as at 1x. `FrontFx` reads them every frame from
  `ArenaFrame.blockSource`: the `PacedBlockSource` `arenaContent` is handed
  (`blockReads`), which reads the simulation at most ten times a second -
  the CPU simulation counts its blocks per read in a new tick - and which
  `StageFrame` shares with the minimap. Keep one per simulation
  (`PacedBlockSource.over`), never one made per frame: the fronts start
  over for another source (a new match, a replay starting over or seeking
  back), and on a tick gap of two seconds or a tick going back.
  `ReplayScene` hands no source while a seek plays on.
  It reads nothing else of the war and changes nothing, so the CPU, the GPU
  and replays show it alike. Both painters draw its marks over the colonies,
  under the weapons' effects; their number is capped by a front budget per
  screen resolution (`frontBudget`), the same with reduced motion.

## The arena choice (#3361)

- The arena a match is drawn in (only the stage's look and sound,
  `ArenaStage.theme`) is picked on the New game briefing, in every mode but
  the campaign, and online by the host in the room
  (`menu/new-game/arena-select.component.ts`). It is no device setting: nothing is
  stored, and a stored `arena` of an older release is ignored.
- `ArenaChoice` (`arena-choice.ts`, root) holds the pick for the level set
  (`store.online()?.levelId ?? store.levelId()`; another level starts over
  on its own) and what the stage draws, `drawn`, from the pure
  `drawnArena`: the level's own in a campaign match (against the computer
  with `freePlay` off), the host's word at an online guest (earned there or
  not), else the pick once earned (`activeArena`, gold on its level) where
  it was made for the level played: a ghost race or a challenge on another
  level draws that level's own. The daily level, endless runs and the
  training leave the level set alone, so the pick holds for all their
  matches. "Continue" (`PlayFlow.playFurthestLevel`) is a campaign match
  even after free play: it sets the play kind to `campaign`.
- Online the host sends its pick for the room's level as the feature
  `arena` (`{ k: 'arena', levelId, arena }`, `OnlineMatchService.sendArena`)
  once connected and on every change (only an arena it has earned, as it
  draws it itself); the guest takes it for that level
  only and shows it read-only. Never let the arena reach the simulation,
  the replay or the lockstep: `game-state.service.spec.ts` keeps a recorded
  match free of it.
- The briefing's preview and colours, and the room's next level, show the
  arena drawn (`levelPreviewScene(levelId, arenaId)`, previews cached per
  level and arena).

## Usage statistics

- The game measures through `injectGameAnalytics()`
  (`analytics/game-analytics.ts`), typed by `GameEvents`; the calls do
  nothing unless the remote's app config provides analytics and the player
  said yes. A new event goes into `GameEvents`, `docs/analytics.md` and the
  privacy page (section 11).
- `analytics/` holds the catalog and the screen views only and imports
  nothing of what it reports on (#3540): what works out an event sits next
  to its subject (`state/match-analytics.ts`, `stage/user-properties.ts`).
- Matches: `GameStateService` tells `MatchAnalytics` when a match starts,
  ends and is left; what the match was (mode, level, ruleset) and what it
  earned is worked out there, not in the state. `MatchAnalytics` injects
  nothing of the game: `GameSettingsService` injects `GameStateService`, and
  its constructor changes the match setup, so free play is a user property
  set from the stage (`reportUserProperties`).
- Screens: the stage's panel gives the `screen_view`s (`trackScreenViews`),
  `match` while one runs.
- Settings: `GameSettingsService.set` reports the settings `SETTINGS`
  marks `reported` (`settings/setting-change.ts`), not the match setup,
  the volumes or what the game remembers for itself.
- The consent question (`StatsBannerComponent`, `StatsConsent` in `stats-consent/`) comes before
  the guest and install banners and only once `GameAds.consentSettled`.
  `/watch` stays free of analytics (the narrow entry); its page view comes
  from the router.

## Texts: English and German

- Every text the player sees goes through `I18nService.t` or the `t` pipe
  (`src/lib/i18n/`), with an English and a German entry in the area's
  `en/` and `de/` files (`src/lib/i18n/texts/`, merged in its
  `dictionaries.ts`). The English of the areas the engine renders into its
  state (`achievements`, `game`, `levels`, `training`) is the engine's
  (`ENGINE_EN`, its `src/lib/i18n/en/`); their German is here. A key the
  engine builds goes into one of those four areas. The game's `GameText` and
  `TranslationKey` come from
  `i18n/game-texts.ts` (the engine's `GameText` widened to every key of the
  game); a text the engine builds is one too. Keeping the texts here keeps
  a copy edit out of the engine's gates and the functions' deploy ([#3103](https://github.com/WolfSoko/wol-sok-mono/issues/3103)).
  The training missions' tips are a game-owned area, `trainingTips`, not
  the engine's `training`: the engine builds no tip key, and the briefing
  fills `{steerLeft}`, `{steerRight}` and `{boost}` with the keys in force
  (`controls/training-tip-params.ts`, [#3327](https://github.com/WolfSoko/wol-sok-mono/issues/3327)).
  No literal user-facing strings in templates or notices.
- The language itself (the browser's, the player's choice, the locale) is
  `GameLanguage` of `feat-bacteria-game-kit` (`libs/features/bacteria-game-kit`,
  #3218), which the admin area reads too; `I18nService` hands `language`,
  `locale` and `setLanguage` on to it and keeps only the texts. The player's
  choice is still stored by `GameSettingsService` (the `language` setting).
  The avatar (`AvatarComponent`, `feat-bac-kit-avatar`, and its art) is the
  kit's too; the game takes both from `@wolsok/feat-bacteria-game-kit`, a
  file the start loads only from its `/language`.
- `I18nService` imports no texts: the remote hands them over with
  `provideGameTexts(GAME_DICTIONARIES)` (from the entry
  `@wolsok/feat-lazy-bac-game/texts`) in its app config. Imported by the service, the texts shared a
  chunk with the engine, and a one-word change renamed 56 scripts (3.1 MB)
  the PWA's service worker downloads again on every release; now it renames
  the texts' chunk and the app config that provides them (#3342). So no
  file under `src/lib/` imports a value from `i18n/texts/` (type imports are
  fine; `.oxlintrc.json` fails it), and the specs get the texts from their
  setup (`gameTextsForSpecs` of the `testing` entry, on the platform, which
  `TestBed.resetTestingModule()` leaves in place).
- The app's start (its `main.ts`, app config, routes, update offer and
  statistics) takes the lib only through the entry
  `@wolsok/feat-lazy-bac-game/start` (`src/start.ts`, #3368): the support
  options, the texts' provider, the language, `PlayInProgress` and the named
  Firebase app. Keep it free of the routes, the stage and the cloud's
  backends, or the game and Firebase land in the app's `main.js`; an
  `.oxlintrc.json` override fails an import of the lib's index there.
- The state and the engine keep ids, not texts: level names, achievement
  texts, colour names and the like are looked up by their id in the
  components; the engine renders only the English strings its state
  carries (`english()`), never another language.

## The menu's folders (#3301)

- `menu/` keeps no file at its top level: one folder per screen group
  (`main/` with `bacterium/`, `new-game/` with `online/`, `colony/`,
  `profile/`, `friends/`, `achievements/`, `help/`, `settings/`) and
  `menu/kit/`, the widgets more than one group or a folder outside `menu/`
  uses (`screen-header`, `dna-helix`, `dna-counter`, `achievement-icon`,
  `achievement-count`, `swarm`). A new screen gets a folder of its own; a
  widget a second group needs moves to the kit.
- The direction: a screen group takes its own folder, `menu/kit/` and the
  lib's domain folders, never another group; the kit takes no group; the
  rest of the lib takes `menu/kit/` and the entries named in `ENTRIES` of
  `src/lib/menu-boundaries.spec.ts` (the screens and the profile gate for
  the shell, the online room for the winner card), each only from its
  listed importers; `flow/`, `state/`, `net/`, `storage/` and
  `weapon-pad/` take nothing from `menu/`. That spec resolves every
  relative specifier (TS imports, `jest.mock`, `templateUrl`/`styleUrl`,
  Sass `@use` in stylesheets and inline styles) and fails a breach; a new
  outside import of a screen group is a new row there. Specs,
  `src/testing/`, `src/testing.ts` and `src/test-setup.ts` may reach what
  they test or fake.
- The game's look, the tokens every screen, the stage, the HUD and the
  in-match widgets `@use`, is the lib-level `_screen.scss` (namespace
  `screen.`), not part of `menu/`.

## The bacterium menu (#3194)

- The main menu shows its actions as the parts of a 3D bacterium
  (`menu/main/bacterium-menu.component.*`; the toggle that held it back went in
  [#3210](https://github.com/WolfSoko/wol-sok-mono/issues/3210), with the
  old play buttons and action tiles); Settings, Help, Support and Admin
  stay tiles below it. The parts and where they sit are
  `menu/main/bacterium/bacterium-items.ts` (`bacteriumItems`, the main menu's
  one item list: label, icon, badge, when it shows and `ready`, while its
  DNA buys something, which makes part and lobe glow gold
  ([#3227](https://github.com/WolfSoko/wol-sok-mono/issues/3227));
  `BACTERIUM_ANCHORS`, which the shader and the buttons both read), the
  look by XP `bacterium-look.ts`; `MainMenuComponent.pickPart` is the one
  way to act on an item. A new menu item gets its anchor, its place in
  `bacteriumItems` and its case in `pickPart`.
- The cell is one WebGL2 fragment shader (`bacterium-shader.ts`, a
  raymarched SDF in an orthographic view, so a lobe sits right under its
  button), drawn by `bacterium-renderer.ts` at 30 fps at most and 1.5
  device pixels a CSS pixel. No three.js: it would break the
  `allScript` budget. The main menu loads it in a `@defer (on immediate)`
  block, its own chunk, which keeps it out of the game's largest one (the
  `anyScript` budget); specs await `whenStable()` before they look for
  it. The parts are real buttons and links over the
  canvas, which is `aria-hidden`. `BACTERIUM_RENDERER` answers null
  without WebGL2, on a software renderer (SwiftShader takes about 200 ms a
  frame) or for a shader the device refuses; then a CSS cell with the same
  parts stands in. Specs provide a renderer of their own (or `() => null`).

## Films

- Seven rendered films play on the stage (`films/`, catalog
  `film-catalog.ts`): the intro (`title-dish`) as the game opens, the
  tutorial "move and eat" (`feeding`) before the training's first two
  missions and a new player's first match, the victory film
  (`bacteria-fight`) after the first win on "Bloodstream", the phage
  strike's (`phage-strike`) as the player buys that weapon, and a boss
  reveal before each boss level (`meltdown`, `patient-zero`,
  `leviathan`; `BOSS_FILMS` in `boss-films.ts` maps level to film, and
  its spec fails on a boss level without a film). All are on "How to
  play" (`FilmListComponent`): the victory film once its level is won,
  the weapon's while the weapon is owned, a boss film once its level is
  open on the campaign's ladder (`ladderLocks`) or the device has shown
  it. `FilmButtonComponent` is
  the one button that plays a film the player asks for.
- The files are the game site's own, `/videos/<file>.mp4` with a poster
  `<file>.jpg` (`apps/bacteria-game-remote/src/videos`), fetched when a
  film plays: no script bundles them and the service worker does not
  cache them. `filmSources` is the one place that builds their URLs,
  relative to the game's site. The remote's `src/films.spec.ts` holds the catalog
  against that folder: every film's picture and poster is there, and no
  file besides. The catalog keeps no length: the player reads it off the
  picture.
- **Every film fails open.** `FilmScreen` (stage-level) shows one film at
  a time and resolves `play()` with how it ended, never rejecting; a
  caller goes on alike after every ending: `watched`, `skipped` (the
  player's tap or key), `failed` (never shown as it should) or `closed`
  (the game took it off the screen itself: a match that started, a pause
  the system forced, the stage going). Only `watched` and `skipped` are
  the player's; a rule that remembers "seen" takes those two. Its
  deadlines (not started within `FILM_START_TIMEOUT_MS`, still showing
  `FILM_OVERRUN_MS` past its length, no player on the stage) end a film as
  `failed`, so nothing waits for a film for good and the game's music,
  silent while `showing()` is set, always comes back. The length is the
  picture's own (`FilmPicture.lengthMs`, the `<video>`'s `duration`), and
  `FILM_LENGTH_UNKNOWN_MS` where it does not tell. Never await
  anything of a film but `play()`, and after it check that the stage is
  still there (`DestroyRef.destroyed`): the promise also resolves as the
  stage goes, while the root services a start would use live on. A
  `<video>` plays off the page's thread and needs it to start, and the
  game blocks that thread for seconds as it boots: so a deadline is
  counted in short steps (`FILM_DEADLINE_STEP_MS`) and asks the player
  how far the picture is (`FilmProgress`) before it gives a film up,
  rather than trusting that the `playing` event came in time. On a hidden
  page the deadline stops, with no timer left running, and goes on with
  what was left of it once the page is back.
- `FilmPlayerComponent` is the one `<video>`: sound where the browser
  allows it, muted after a `NotAllowedError` (the intro in a tab that had
  no gesture yet), at the volume `filmVolume` reads from the sound
  settings (`soundSettingsOf`, as the game's own sound). A tap anywhere
  skips, and Escape, Enter and Space through `FilmScreen.keyDown`, which
  `StageInput` asks before anything else, as it does `keyUp`; in the
  browser's own fullscreen that Escape never reaches the page, so the
  stage's `onFullscreenChange` skips the film instead
  (`FilmScreen.escape`) and does nothing else. For `FILM_SKIP_GUARD_MS`
  after a film left the screen (`settling`) a shield keeps taps from what
  lay under it and `keyDown` keeps the keys, and the key that skipped it
  stays the film's until it is let go of (`keyUp`): the second tap of a
  double tap, or a held Enter, must not press the menu. A hidden page
  holds the film (paused by the browser or by the player component) and
  plays on when it is back; a pause while the page stays visible
  (a call, headphones pulled, a media key) ends the film as `closed`
  after `FILM_PAUSE_GRACE_MS` - once its picture has run (`playing`): a
  pause before that is part of a start that failed (WebKit pauses a
  picture it cannot play, before or without its error), which the start's
  deadline ends as `failed`. The price: a real pause in the film's first
  moment (a call, a media key) now waits for that deadline and counts as
  `failed`, not `closed` (the intro's logo page follows, the tutorial is
  not offered again that visit). A film that ended as `failed` or `closed`
  stops loading its file once it has faded (`FILM_LEAVE_MS`, which the
  stylesheet takes from the component); one the player watched or skipped
  loads on, so the browser's cache has it whole the next time. A film whose
  catalog entry names `titleFromMs` (the intro, 3 s) shows the game's name
  in the right half of its picture once the picture's own clock
  (`currentTime`, on `timeupdate`) reaches it; the name is placed against
  the picture's 16:9 frame inside the film's size container, not the
  stage, so it never lands on the bars. What only
  moves to be looked at holds still under a film: the main menu's cell
  and the Evolution screen's preview take `covered` and draw a frame the
  moment the film leaves.
- When each plays is a service of its own: `IntroFilm` (once per page visit, setting `introFilm`; the stage calls
  `opening()` whenever the profile gate opens, which on a slow start
  happens twice: on the gate's timeout and when the cloud's player
  arrives. A call while an opening is under way gets that same opening,
  so it never takes the loading screen from the intro. `IntroFilm` owns
  the loading screen from then on (`splash.ts`): without a film it goes at once; with one it
  fades out (`hideSplash`, kept in the page) once the player is rendered
  over the menu, over the film's poster, its first frame, and after a
  `watched`, `skipped` or `failed` film it comes back as the logo page
  (`showLogoPage`: class `logo-page`, no loading bar, moved into the
  fullscreen element where the stage is in native fullscreen, held
  `LOGO_PAGE_HOLD_MS`; a tap or the film's skip keys (`skip-keys.ts`)
  after `FILM_SKIP_GUARD_MS` end it, no key pressed alone reaches the game
  while it shows, and it lets go once something else removed or hid the
  splash; `index.html`'s fallback spares a splash with `done` or
  `logo-page`) before the menu; after a `closed` one it goes at once. A
  match that starts by itself, the browser leaving its fullscreen and the
  stage going end the logo page too, as they end a film: the stage calls
  `IntroFilm.giveWay()` (`endLogoPage`). The intro
  played from "How to play" goes straight to `FilmScreen` and ends where
  the player was), `TutorialFilm` (once per device, `tutorialFilmSeen`;
  `beforeMatch({ kind, mission })` holds the whole rule, which
  `PlayFlow.startOnTap` takes as the start's prelude: in the modes of
  `TUTORIAL_KINDS`, before `steer` or `feed`, `TUTORIAL_MISSIONS`,
  whatever the player's XP, and before a player without XP's first
  campaign, free-play or training match; a failed film is not offered
  again that visit, `FilmSession`; the training's mission list offers it
  above its rows), `BossFilm` (the tutorial's rules per boss film: once
  per device, `bossFilmsSeen`, a list of film ids; `beforeMatch({ kind,
  levelId })` before a `campaign` or `free` match on its level,
  `BOSS_FILM_KINDS`; a failed one is not offered again that visit,
  `FilmSession.bossFilmsFailed`. `PlayFlow.filmBefore` asks the tutorial
  first and the boss film only where the tutorial is not due - one film
  per start; `MatchEnd` asks it on the result screen's tap for "next
  level", "again" and the campaign, plays it over the arena turning to
  dust and starts the match after it through `PlayFlow.startAfter`, which
  starts nothing once the stage moved on or is gone), `VictoryFilm` (a first win read from the medallions,
  so once per player on any device) and `WeaponFilm` (the Evolution
  screen tells it of every weapon bought, once the purchase's own moment
  is over - the light of the landing faded, `Landing.faded` of
  `evolution-fx.ts`, and the flash gone through the colony - and only
  while the screen is still open; the phage strike's film plays once per
  page visit, so a re-buy after a reset brings it again on a later visit
  and nothing is stored for it). With reduced motion no film starts by
  itself: the five ask `FilmScreen.canStartUnasked()`; one asked for with
  a film button goes straight to `play()` and plays.
- The films send no statistics. What they store on the device (the three
  settings) and that they load from the game's server is in the privacy
  page, sections 2 and 3.
- Specs stub playback with `stubMediaPlayback`, the motion query with
  `stubReducedMotion` and a page in the background with `setPageHidden`,
  which tells the page as a browser does (`src/testing/media-stubs.ts`);
  `stubReducedMotion` and `stubTouch` share one `matchMedia` stand-in
  (`media-query-stub.ts`), so neither undoes the other. `stubAnimations`
  (`animation-stubs.ts`) lets a spec end the Web Animations a purchase
  waits for. A stage without the player's template shows no film, so the
  flows' specs start matches as before. A spec of a component that holds
  a film button provides `FilmScreen` (and `VictoryFilm`, `WeaponFilm`,
  `BossFilm` for the list; `BossFilm` reads the settings, so a spec that
  picks a language or a key first injects `GameSettingsService`, as the
  game opens with it). The e2e page object takes the films a device may start
  by itself as its second argument (`new BacteriaGamePo(page, { films:
  'tutorial' | 'all' })`, none unless told) and stores the settings
  before the device's first visit;
  `e2e/films.spec.ts` covers the films so that each test holds whether
  the browser can decode H.264 or not, and with the files blocked. The
  tutorial before a level is for a player the game knows to be new: its
  tests wait for `whenProfileKnown()` (the curtain's `data-profile`),
  since the menu shows before that once the cloud has kept silent for
  three seconds.

## Busy indicator

- A tap that sets heavy work off runs it through `StageBusy.run`
  (`busy/stage-busy.ts`): the stage shows its spinner
  (`StageBusyComponent` with `BacteriaSpinnerComponent`, which keeps
  moving while the work blocks the main thread), the browser paints it,
  and only then the work runs; a tap meanwhile is dropped, a key ignored (`StageInput.keyDown`). The menus
  wrap their steps (New game, the training, a mode, a mission, a level,
  Next); a match is started by the stage through `PlayFlow.startOnTap`, which asks
  for the fullscreen on the tap itself first (WebKit takes it nowhere
  else) and keeps the spinner up until the match runs, a ranked
  declaration included. Back, the stepper's header, taps during a match,
  the host's online start (lockstep) and the result screen's ways on
  stay immediate. Specs await `fixture.whenStable()` after such a
  tap; the stage's specs, which leave its template out, hold the work
  with a spy on `run` instead.

## Clearing the arena (the vaporize effect)

- The stage clears the arena after a match through `resetGame$`
  (`PlayFlow`, `flow/play-flow.ts`), with the effect run by
  `ArenaStage.vaporize` (`stage/arena-stage.ts`): `resetting` is true
  while the `@wolsok/thanos` directive on `.thanos-container` turns the
  last frame to dust, and the panel shows nothing meanwhile. Whatever the
  effect does, the stage must come back: the effect runs on the stage's
  own subscription to the directive's cold `vaporize$` and is cancelled at
  the set length plus `VAPORIZE_SLACK_MS` (a capture that finishes later
  must not lay its canvas over the menu), an effect that fails - at once
  included - is logged and the reset goes on, and `resetting` is cleared
  even when `GameStateService.reset()` throws. Both the reset and the
  dissolve below take "the effect is over" from `effectOver`
  (`stage/effect-over.ts`), which logs a failure and completes.
- A match end turns the arena to dust before its result (#3185):
  `MatchEnd` plays the end's sound and buzz and calls
  `PlayFlow.dissolveArena()`, which runs `ArenaStage.dissolve` while
  `dissolving` is true (the panel shows nothing, as while `resetting`);
  the result panel comes once the effect is over, over the hidden arena
  frame. The reset after the result takes that dust from `vaporize()`
  once instead of playing a second effect (a reset begun during the
  dissolve waits for it); every other reset (Quit, Give up) vaporizes as
  before. A start (`PlayFlow.startGame`) drops leftover dust and shows the
  arena with its first frame (`ArenaStage.newMatch`); online starts that
  come in over a result reset first (`OnlineFlow.whenArenaClear`).
- The directive fades its element back in by itself when it is done. The
  stage hides `.arena-frame` the moment the effect is over
  (`ArenaStage.hideUntilPainted`) and shows it again only once both the
  stage rendered what follows (`afterNextRender` in `resetGame$`, which
  calls `stageRenderedAfterReset`) and the arena painted its next frame
  (`StageFrame.scene.painted`, which calls `arenaPaintedAfterReset`),
  whichever comes last: a paint alone lands on the next animation
  frame, often ahead of a slow change detection, and would show the old
  level under no menu. So it never flashes up between the dust and the
  menu screen, or before the next match's first frame. A new vaporize
  reveals it first, so the snapshot is never taken of a hidden arena.

## The stage's parts

- `BacteriaGameComponent` provides one of each of the services in
  `stage/` (`providers`), so every stage has its own: `StageFullscreen`
  (the full-viewport layout and the browser's Fullscreen API),
  `ArenaStage` (the arena's grid, layout and canvas size, the painter and
  the simulation it picks, the vaporize effect), `StageFrame` (the game
  loop's frames: camera, shake, ambience, minimap, adaptive quality and
  the HUD's frame timings) and `StageInput` (pointer, pinch, wheel, keys,
  touch pads). `StageFrame` and `StageInput` depend on `ArenaStage`, never
  the other way round.
- The players' keys and mouse buttons are bindings (#3317,
  `controls/control-bindings.ts`): per seat (left, right) an input for up,
  down, left, right, boost and weapon, keys by `KeyboardEvent.code`, the
  middle, right, back and forward mouse buttons (`Mouse1`..`Mouse4`) for
  boost and weapon only. They are the device setting `controls`, handed by
  `GameSettingsService` to the root `ControlBindings`, which `StageInput`
  (boost, weapon, the held keys in `keysPressed` as codes) and
  `PlayerService` (steering, `steeringSets`) read; with one local human the
  right seat's inputs are that human's too (`humanForInput`). Settings →
  Controls (`menu/settings/controls-settings.component.ts`) rebinds them, an
  input another action holds swaps; P, F, Escape and Tab stay the game's.
  The help screen and the training's briefing (its tips, #3327) show the
  keys in force. A play input matches
  `event.code` through the bindings, never `event.key`.
- The services take the template's parts from the component through
  `bind`: `StageFullscreen.bind` the stage element, `ArenaStage.bind` an
  `ArenaStageHost` (the view queries, read on every use, and `declaring`,
  which moves the war onto the online grid). The `@HostListener`s stay on
  the component (Angular binds them to the host) and hand on to the
  services; what Escape and the browser leaving fullscreen do depends on
  the menu, so the component decides it (`onEscape`,
  `onFullscreenChange`).
- `TouchPadsComponent` (`stage/touch-pads.component.ts`) draws the seats'
  joysticks and pads. Its host is `display: contents`, so its sticks and
  seats are cells of the stage's grid; the seating plan lives in its
  stylesheet.
- The rest of the stage's state lives in services of its own, provided
  the same way (all of them listed in `STAGE_PROVIDERS`,
  `stage-providers.ts`, which the component and the flows' specs use):
  `HudState` (`hud/`: what the HUD, the panels and the menus show of the
  match and its setup; read-only, the clock's text in the pure
  `match-clock.ts`), `PlayFlow` (`flow/`: the open screen and panel, the page of the
  settings open (`settingsPage`, null for their overview, #3360: `back()`
  and Escape lead from a page to the overview), the
  modes a new game starts, the ranked declarations, starting (through
  `GameStateService.startMatch`, which owns the frame loop's order),
  pausing and clearing a match; the mode last played is the pure `playKindOf` in
  `play-kind.ts`), `MatchSetup` (the menus' picks for the next match),
  `OnlineFlow` (hosting, joining, challenges, the matchmaking's and the
  host's starts, and what a link's hash brings in; `start()` sets it
  going from the component's constructor) and `MatchEnd` (the end's sound
  and buzz, the result screen's ways on). They depend downwards only:
  `MatchEnd` and `OnlineFlow` on `PlayFlow`, `PlayFlow` on `HudState` and
  the stage services, never back. The films' services (`films/`, see
  "Films") sit below the flows too: the stage asks `IntroFilm` as it
  opens, `PlayFlow` asks `TutorialFilm` and `BossFilm`, `MatchEnd` asks
  `VictoryFilm` and `BossFilm`,
  the Evolution screen tells `WeaponFilm`, `StageInput` hands the keys to
  `FilmScreen` first, and none of them knows the flows. A start that has to wait for the clear
  arena listens to `PlayFlow.arenaCleared$` rather than reaching into the
  reset.
- What the next match is and what follows from it live in one pure
  module, `state/match-rules.ts` (here, not the engine): the store's
  `next` (`OneMatch`: `setup`, `ghost`, `mission`, `daily`, `endless`,
  set for one match and reset to `setup`), merged with the online seat
  into `nextMatch`, and `matchRules(next, setup)`, which the store exposes
  as `matchRules`: the kind, level and plan mode, the mission, whether it
  records, evolves, earns or counts in a series, its ranked attempt, pause,
  restart, grid and locks. A new kind of match is a variant there and a
  row in `match-rules.spec.ts`; callers read the rules, never the variant's
  fields to work out a rule again.
- The template reads those services directly (`hud.clockText()`,
  `flow.show('menu')`, ...); the component keeps the layout, the
  `@HostListener`s, Escape and the browser leaving fullscreen, the music,
  the GPU self-test and the settings switches that answer with a tick or
  a buzz.
