# Spec: find a Play-only account by its name and delete it ([#3394](https://github.com/WolfSoko/wol-sok-mono/issues/3394))

## Goal

A Play-only player who asks for deletion by email gives the name their
profile shows. Without an online profile that name exists only as the
Firebase Auth `displayName`, which the Firebase console cannot search. The
owner finds such an account in `/admin` by the start of its name and deletes
it there.

## What changed since the issue was written

The issue wants the delete command to delete the Auth user and leave the
rest to the `auth.user().onDelete` erasure. That trigger is gone since
[#3303](https://github.com/WolfSoko/wol-sok-mono/issues/3303): no function
learns of an Auth deletion, and an account is erased by `erasePlayer`, called
by whoever deletes it. The intent of point 3, one erasure path, stays: the
command runs the same code as the player's own deletion.

## Non-goals

- Self-service deletion and `/delete-account`
  ([#3386](https://github.com/WolfSoko/wol-sok-mono/issues/3386)).
- Searching the names of Google accounts: that `displayName` is usually the
  person's real name, and a Google player can delete the account in the game.
- A search index of names in Firestore: a second store of personal data for
  a rare task.

## Decisions

### D1: The search is an admin command, `accounts.find`

- `target: null`, `args: { prefix }` (1 to 100 characters, not only spaces),
  reason optional, not destructive.
- `adminCommand` goes through every Auth user (`authUsers()`, as
  `stats.recount` does) and keeps the **Play-only** ones: no sign-in provider
  and the `playGames` claim. A name matches by its start, whatever its case.
- Why a command: the client never calls a function, and rules, owner check,
  audit and once-only run are there already. Auth has no search by name.
- The answer goes back on the command as
  `found: { accounts: [{ uid, name, createdAt, activeAt }], uids, total }`, sorted by name, 50
  accounts at most, `total` counting all. The shape and its parser live in the
  engine's `/cloud` (`records/found-accounts.ts`).
- The audit keeps that a search ran and how many it found, never the prefix
  or a name: the audit lives two years, the command a day (TTL).

### D2: The deletion is an admin command, `player.delete`

- `target: { uid }`, no arguments, a reason, **destructive** (a sign-in within
  the last hour, checked by the rules).
- Server: `not-found` when Auth holds no such account, `is-admin` for an
  account with the `admin` claim. The lookup reads Auth afresh, and a failing
  lookup fails the command rather than passing the check.
- Then it does what `deleteOwnAccount` does up to the Auth deletion, through
  shared code (`erasure/delete-account.ts`): read the ban tombstone, erase
  keeping the ban, delete the Auth account. A failure keeps the account and
  answers `internal`; the owner may send it again.
- The second erasure is the daily `accountSweep`'s, not the command's (changed
  in review): the player's game learns nothing of the deletion and its token
  writes on for up to an hour. The command marks `boardMembers/{uid}` with
  `deletedAt`, the sweep leaves a mark younger than two hours to its next run,
  then erases the account again, the ban last.
- It takes any account but the owner's, not only Play-only ones, since players
  with a profile write the same email.

### D3: The command survives its own erasure

`PLAYER_DATA` deletes the owner's `adminCommands` about a player, which would
take the running `player.delete` before its result is written, and the admin
view would wait for ten minutes. The erasure therefore spares the command that
runs it (`ErasureContext.runningCommand`). It holds the uid and the reason,
no name, and goes with its TTL; the audit keeps the same two anyway.

### D4: A search result about a deleted account goes with it

`adminCommands` is also erased by `found.uids` (array-contains), so the search
that led to a deletion does not keep the name until TTL takes it. The
`field` entries of `PLAYER_DATA` get an optional second, array field for it.

### D5: The admin area

- **Profiles**: beside "Search", a button "Search Play accounts" takes the
  same text field and shows the matches (name, uid, created, last active, "Delete
  account") in place
  of the profile table, with a hint when only the first 50 are shown. A row
  links to the player view.
- **Player view**: "Delete account" among the actions, where a profile gives
  the name.
- The confirmation is the existing command dialog, asking for the reason. Its
  title names the name **and** the uid, and it warns that the account and its
  data go for good.
- Texts in English and German.

### D6: Memory

`adminCommand` gets 512 MiB instead of 256 MiB, as `deleteOwnAccount` has for
the same erasure.

## Acceptance

1. An admin finds a Play-only account without an online profile by the start
   of its display name (emulator spec of the command, component spec).
2. Google accounts, guests and nameless accounts are not in the answer.
3. An admin deletes the account after a confirmation naming uid and name; the
   data is erased, the Auth account deleted and the command answered `ok`
   (emulator spec with the real erasure).
4. The owner's account cannot be deleted this way; an unknown uid answers
   `not-found`.
5. A non-admin can create neither command (rules test), and the function
   refuses a writer who is no longer the owner.
6. `player.delete` needs a sign-in within the last hour (rules test).
7. A ban outlives the deletion through its tombstone, as with the player's
   own deletion.

## Known limits

- What a game still open writes in the hour after the deletion stays until the
  sweep takes it: a day at most, two if the sweep runs within two hours.
- A search reads every Auth account. That is a page of 1,000 a request, no
  Firestore reads, and searches are rare.

## Open questions

None.
