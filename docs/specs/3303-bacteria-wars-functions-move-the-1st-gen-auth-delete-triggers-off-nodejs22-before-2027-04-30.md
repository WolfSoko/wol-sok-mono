# Spec #3303: move the 1st-gen Auth triggers of `bacteria-wars-functions` off `nodejs22`

## Goal

`bacteria-wars-functions` holds no 1st-gen function any more and deploys on
a supported Node runtime above 22 (`nodejs24`) before Google deprecates
`nodejs22` on 2027-04-30. What the four 1st-gen Auth triggers do today
still happens:

| Today (1st gen, `triggers/erasure.ts`)                        | What it does                                                                                                                   |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `countAccount` (`auth.user().onCreate`)                       | `stats/accounts` + 1, `boardMembers/{uid}.accountCounted`/`accountCreatedAt`, and for a Google sign-up the ban tombstone check |
| `deletePlayerReplays` (`onDelete`)                            | `erasePart('replays')`                                                                                                         |
| `deletePlayerData` (`onDelete`)                               | `erasePart('social')`                                                                                                          |
| `deletePlayerBoards` (`onDelete`, secret `BAN_TOMBSTONE_KEY`) | `erasePart('account')`: boards, bans with tombstones, audit, count - 1                                                         |

## Non-goals

- Other functions of the codebase, beyond what the runtime move needs.
- Identity Platform (the paid upgrade of Firebase Auth). Both of its
  routes, Eventarc on its audit logs and the blocking function
  `beforeUserCreated`, need the upgrade, audit log configuration and a
  console step, and neither runs in the emulator, so neither is testable
  here.
- A UI in `/admin` for deleting an account: the sweep below erases an
  account the owner deletes in the Firebase console.

## Where accounts are created and deleted

- **Created:** every visitor gets an anonymous guest account on first visit
  (`sign-in.service.ts`); Google sign-in and the Play Games custom token
  create accounts too. Many guests never write anything.
- **Deleted:**
  1. the player, in Settings → Account → Delete account
     (`FirebaseGameAccount.deleteAccount`: re-authentication with a popup
     for a Google account, then the client SDK's `deleteUser`);
  2. `guestCleanup`, whose bulk `deleteUsers` fires no trigger, so it runs
     `erasePlayer` itself first (unchanged);
  3. the owner, in the Firebase console (a request through the
     `/delete-account` page, a moderation case).

## Decisions

### D1. The player's deletion becomes a command document (issue option 2)

The game writes `accountDeletions/{id}` (the command envelope `uid`,
`createdAt`, `expireAt`, nothing else) and a 2nd-gen trigger
`deleteOwnAccount` (through `commandTrigger` and `runCommandDocument`, so
writer check, `result`, Sentry and no retries come as with every command)
runs `erasePlayer` with the tombstone context of today's
`deletePlayerBoards` (`BAN_TOMBSTONE_KEY`, `playGamesTombstoneOf`) and, once
every part succeeded, deletes the Auth user (`auth.deleteUser`). The game
waits for the result and then signs out; Auth's listener signs in the next
guest as today.

Why: it is the repo's pattern for everything the client asks of the server
(ADR 0011, 0012), testable in the emulator, and it erases **before** the
account goes, like `guestCleanup`: a failed erasure leaves the account and
reports `failed` to the player, who can try again, instead of an account
gone with its data left behind. Eventarc on audit logs (option 1) needs
Identity Platform (non-goal).

- **Rules:** create only for the signed-in writer's own uid, while banned
  too (every deletion is allowed while banned); for an account with a
  provider only with a sign-in younger than 5 minutes
  (`request.auth.token.auth_time`), the guarantee Firebase's
  `requires-recent-login` gave the client's `deleteUser` (the game already
  re-authenticates Google accounts with a popup first). No read, update
  or delete by clients except reading the own command for its result.
- **Erasure table:** `accountDeletions` is a player's collection, so it
  gets its `PLAYER_DATA` entry: `keep`, since the command must carry its
  result back to the game after the erasure, and TTL on `expireAt` deletes
  it after its day, usually within another (`firestore-indexes.spec.ts` checks the TTL).
- **Time of asking:** the command carries the time of asking in the
  server's time (`requestedAt`, ms: the device's clock corrected by its
  skew, measured from a freshly fetched ID token); the rules take it only
  within 5 minutes of the server's time (`ACCOUNT_DELETION_WINDOW_MS`), so
  a request held offline longer is refused when it finally goes out,
  never run unseen, and a wrong device clock neither refuses a request nor
  stretches the window (request 2572: Firestore queues writes per user, so
  a write held after a sign-out would never go out at all).
- **Outcome in the game:** `deleted` once the result is `ok`; `pending`
  when the write was confirmed but its answer cannot be read (none while
  the trigger may run, `ACCOUNT_DELETION_TIMEOUT_S` plus a cold start, or
  a failed listener): it may have run, so the game signs out as on
  `deleted`. `offline` when the server's time cannot be fetched or the
  write is not confirmed within the window (plus 10 s for the round trip):
  nothing was deleted, the player stays signed in and may try again
  online. A refused write is `sign-in-again` for a Google account (sign-in
  too old), else `failed`, as is the functions' refusal (a second request
  is harmless, the erasure is idempotent); `cancelled` as today. A wrong
  device clock gets no outcome of its own: the server-time stamp leaves the
  rules nothing to refuse it for.

### D2. A daily account sweep replaces `countAccount` and erases orphans

A 2nd-gen scheduled function `accountSweep` (daily, 03:11 UTC, before
`guestCleanup`, `maxInstances: 1`, no retries) pages through Auth
(`listUsers`, the same port `stats.recount` and `guestCleanup` use) and

1. **counts** every account not yet `accountCounted` (`getAll` of their
   `boardMembers` in batches) through today's `countAccount` (same
   transaction, `accountCreatedAt` from Auth, the Google tombstone check),
   so `stats/accounts` and `boardMembers` stay as they are;
2. **erases orphans:** every `boardMembers/{uid}` whose account Auth no
   longer holds runs `erasePlayer` (with the `uncounted` claim as
   `guestCleanup` uses it, tombstone `null`: the Google id is gone with the
   account, its Play Games links still give theirs). That covers
   deletions outside the game (the console, any Admin SDK call) that the
   `onDelete` triggers used to catch.

Why a sweep: 2nd gen has no Auth create trigger, and every event-driven
alternative needs Identity Platform (non-goal) or trusts the client. The
count is a statistic; a day's lag is fine.

**What it costs:** the Google ban tombstone check of a newly created
account moves from its creation to the next sweep, or earlier to its first
ranked write, where `checkGoogleLink` already runs it (`rankProgress`,
`acceptReplay`). A banned player who deletes their Google account and signs
up again plays unranked and social for up to a day before the ban comes
back. Accepted (Q1).

### D3. Node 24 and the #3286 pin lifted

`engines.node` becomes `24` (`nodejs24`, GA until 2028-04-30; `nodejs26` is
beta in firebase-tools 15). `package-json.spec.ts` keeps the engine at a
runtime 2nd gen supports and no longer at 22; `main.spec.ts` gets a check
that no export is a 1st-gen function (`__endpoint.platform === 'gcfv2'`
for every one). The Renovate rule from #3286 goes, so Renovate may offer
26 once it is GA.

### D4. Two PRs, both "Part of #3303" (guideline G9)

1. **Step 1:** D1 (command, trigger, rules and rules test, erasure entry,
   TTL, the game's client). The 1st-gen `onDelete` triggers stay: the
   server's `deleteUser` fires them, and the erasure is idempotent, so the
   second run finds nothing. Releasable alone.
2. **Step 2:** D2 and D3: the sweep, the four 1st-gen functions removed
   (`--force` deletes them on deploy), `firebase-functions/v1` gone from
   the codebase, Node 24, the pin's spec and Renovate rule gone,
   `CLAUDE.md` and ADR 0012's notes updated.

## Acceptance

- A1. Deleting an account in the game erases its replays, personal data and
  boards (as `erasePart` does today) and deletes the Auth account; a failed
  erasure keeps the account and shows the error. (Step 1; emulator spec
  of the command, rules test, game spec.)
- A2. A Google account can request its deletion only with a recent
  sign-in; nobody can request another account's deletion. (Step 1, rules
  test.)
- A3. A new account is counted in `stats/accounts` once, with
  `accountCounted` and `accountCreatedAt`, and a Google account with a
  ban tombstone is banned, by the next sweep at the latest. (Step 2,
  emulator spec.)
- A4. An account deleted outside the game (console) has its data erased
  by the next sweep. (Step 2, emulator spec.)
- A5. No 1st-gen function remains in `bacteria-wars-functions`, and it
  deploys on `nodejs24`. (Step 2, `main.spec.ts`, `package-json.spec.ts`,
  the release's deploy.)
- A6. The Node 22 pin, the 1st-gen runtime spec and the Renovate rule from
  #3286 are removed. (Step 2.)
- A7. The privacy policy still describes deletion correctly (section 12:
  what is erased, when). (Step 1, checked; changed only if a statement no
  longer holds.)

## Decided (request 2523, 2026-12-12)

- Q1. A lag of up to a day for the ban tombstone of a re-created Google
  account is acceptable (D2).
- Q2. The sweep runs daily at 03:11 UTC, before `guestCleanup` at 03:41.
