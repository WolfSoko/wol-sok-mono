# Split bacteria-wars-functions' main.ts into a composition root and per-domain trigger modules (#3219)

## Goal

`apps/bacteria-wars-functions/src/main.ts` (820 lines) holds the runtime
wiring, all 22 exported triggers of six domains and the hand-copied glue of
the four command triggers. After this change:

- `main.ts` only starts the runtime and re-exports the trigger modules;
- the shared runtime (Firestore, Realtime Database, secrets, toggles, Auth
  helpers) lives in one module, `runtime.ts`;
- each domain's triggers, with their options and toggles, live in
  `src/triggers/<domain>.ts`;
- the command glue (read the data, resolve the writer, log a refusal) exists
  once, in `commandTrigger()`.

No deployed behaviour changes: the same 22 functions (with today's toggles)
with the same names, triggers, options and secrets, and the same handler
code.

## Non-goals

- No change to any handler module (`boards/`, `erasure/`, `play-games/`, …)
  or to what a trigger does.
- No renamed function (a rename deletes and redeploys it under `--force`).
- No change to the toggles' values in `config.ts`.
- No new tests of the handlers themselves beyond what `main.spec.ts` has.

## Layout

```
src/
  main.ts                    # `import './setup'` + `export * from './triggers/…'`
  setup.ts                   # the setup's side effects only
  runtime.ts                 # what several trigger modules share: db,
                             # realtime, the tombstone key, Auth helpers
  triggers/
    command-trigger.ts       # commandTrigger() and writerOf()
    command-trigger.spec.ts
    replays.ts               # acceptReplay, replayCommand, cleanReplay,
                             # rankReplay, declaredMatch
    boards.ts                # rankProgress, rebuildTop, boardProfileChanged,
                             # hourly
    erasure.ts               # deletePlayerReplays, deletePlayerData,
                             # deletePlayerBoards, countAccount, guestCleanup
    play-games.ts            # playGamesSignIn, playGamesAdoption
    social.ts                # mirrorFriend, mirrorRequest
    admin.ts                 # adminCommand
    relay.ts                 # refreshRelay
    gallery.ts               # featureBest
    site.ts                  # publicSite
```

## Decisions

- **The setup runs in `setup.ts`, `main.ts`' first import, not in
  `main.ts`' body.** The bundle is ESM: every `export * from` of `main.ts` is
  evaluated before `main.ts`' own statements, so a `setGlobalOptions()` there
  would run after the trigger modules defined their functions. `setup.ts`
  holds only `initErrorReports()`, `initializeApp()` and
  `setGlobalOptions({ region: REGION, maxInstances: 5 })`; module requests
  are evaluated in order, so it runs before the first function is defined,
  as it does today. `runtime.ts` stays free of side effects, so importing a
  helper starts nothing. The endpoint snapshot below fails when a 2nd-gen
  function misses the global region or `maxInstances` (checked by moving the
  import last). A first draft ran the setup at the top of `runtime.ts`;
  `/simplify` found the side effects mixed into a helper module and the
  order guaranteed twice.
- **`db()` and `auth()` stay lazy functions**, the Realtime Database, Remote
  Config and Auth stay loaded on first use, so Jest and the emulator keep
  working and functions that never need Auth never load it.
- **One trigger module per domain, named like the handler folders.** The
  issue's "admin/site/relay/gallery" group is split into four modules: they
  share nothing but the runtime, and each module then matches its handler
  folder (`admin/`, `site/`, `relay/`, `gallery/`). Each `X_ON ? … : undefined`
  toggle stays with its trigger.
- **`commandTrigger(options, command, run)`** wraps
  `onDocumentCreatedWithAuthContext` and `withSentry`; on each event it
  returns without running when the document has no data, resolves the writer
  with `writerOf(event)` (`undefined` for an unauthenticated write, else
  `event.authId`), calls `run(id, data, writer)` and logs the result:
  - `command.label` names the command in the log: `<label> refused` for a
    refused result (`ok: false`), as today for `replayCommand`
    (`Replay command`), `playGamesSignIn` (`Play Games sign-in`) and
    `playGamesAdoption` (`Play Games adoption`);
  - `command.logEvery: true` logs every result, `null` included, as
    `<label>`, as `adminCommand` does today (`Admin command`), so the owner's
    commands stay in the log, accepted or not. The log line's fields stay
    `{ id, result }`.

  The options keep `document` and every other trigger option as today, and
  carry no `retry`: a command trigger never retries (`runCommandDocument`
  throws a failed command on).

- **Only what several trigger modules share moves to `runtime.ts`:**
  `db`, `realtime`, `BAN_TOMBSTONE_KEY`, `givesUp`, `playGamesTombstoneOf`,
  `checkLink`, `accountInfo`, `isOwner`, `tombstoneOf`, `authUsers`,
  `userRecord` and `auth`. What one module alone uses stays with it:
  `CLOUDFLARE_TURN_KEY` in `relay.ts`, `PLAY_GAMES_CLIENT_SECRET` in
  `play-games.ts`, `toggles` and `accountUids` in `admin.ts`, `erasureOf` in
  `erasure.ts`, `accountCreatedAt` in `replays.ts`, `mirrorOf` in
  `social.ts`.
- **The unchanged options are pinned by a snapshot.** `main.spec.ts` gets a
  test that maps every export to its `__endpoint` and matches it against a
  Jest snapshot (`__snapshots__/main.spec.ts.snap`), written on `main` before
  the move. The move must leave the snapshot untouched; a later intended
  option change updates it visibly in its diff. The existing export, retry,
  schedule and secret tests stay.

## Acceptance

1. `main.ts` contains no trigger definitions, only the setup import and
   re-exports, and has fewer than 60 lines.
2. `event.authType === 'unauthenticated'` and the "refused" logging exist
   once in `src/`, in `triggers/command-trigger.ts`; the four command
   triggers use `commandTrigger`.
3. The set of exported function names and their endpoints (trigger, options,
   secrets, region) is unchanged: the endpoint snapshot written before the
   move passes unchanged after it, and the built `main.js` exports the same
   names with the same endpoints (compared before and after).
4. `commandTrigger` has its own spec: no data runs nothing; the writer is
   `authId`, or `undefined` for an unauthenticated write; a refusal is
   logged as `<label> refused`; with `logEvery` every result is logged; a
   thrown error reaches the caller (after `withSentry`); the trigger has
   retries off.
5. `npx nx test bacteria-wars-functions`, `test-emulator`, `lint`,
   `typecheck-specs` and `build` pass.
6. CLAUDE.md's "Cloud Functions" section names the trigger modules and
   `runtime.ts` / `setup.ts` where it names `main.ts` for triggers, setup or exports.

## Open questions

None.
