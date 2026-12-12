# Plan #3303: move the 1st-gen Auth triggers off `nodejs22`

Spec: `docs/specs/3303-bacteria-wars-functions-move-the-1st-gen-auth-delete-triggers-off-nodejs22-before-2027-04-30.md`.
Two PRs, each "Part of #3303" (spec D4). Every task is test first; before
each commit `npx nx format:write` and `npx nx affected -t lint,lint-templates`.

## Step 1 (this PR): the player's deletion as a command

1. **Engine contract.** `state/cloud/command-documents.ts`: the collection
   name `ACCOUNT_DELETIONS` and `parseAccountDeletion` (envelope only),
   exported through `/cloud`. Spec beside it.
   Commit `feat(feat-shared-bacteria-engine): account deletion command`.
2. **Function.** `src/erasure/delete-own-account.ts`: `runAccountDeletion`
   through `runCommandDocument`, ports `erase(uid)` and `deleteUser(uid)`;
   erase first, delete the user only after every part succeeded, an Auth
   `user-not-found` counts as done. Pure spec with fakes
   (`delete-own-account.spec.ts`), emulator spec
   (`erasure/erasure.emulator.ts`: the command erases and calls the fake
   Auth). Trigger `deleteOwnAccount` in `triggers/erasure.ts` through
   `commandTrigger` with secret `BAN_TOMBSTONE_KEY`; snapshot in
   `main.spec.ts` updated. Commit `feat(bacteria-wars-functions): ...`.
3. **Rules and data table.** `firestore.rules`: `match /accountDeletions/{id}`
   (create by the own uid with the envelope, `auth_time` within 5 minutes
   unless anonymous, read of the own document); `rules-test` cases;
   `PLAYER_DATA` entry (`keep`: the deletion's own command carries its
   result back to the game, and TTL on `expireAt` deletes it after its day, usually within another);
   TTL in `firestore.indexes.json`.
   Commit `feat(bacteria-game-remote): ...`.
4. **Game client.** `FirebaseGameAccount.deleteAccount`: keep the Google
   re-authentication, write the command through `commandEnvelope`, wait for
   its `result` (as long as the trigger may run), sign out on `ok`; outcomes as spec D1. Fake SDK in
   `testing/` extended as needed; specs for each outcome.
   Commit `feat(feat-lazy-bac-game): ...` (scope as `nx show projects` names
   the lib).
5. **Docs.** `CLAUDE.md` (Cloud Functions, erasure paragraph), ADR 0012 note,
   privacy section 12 checked. Commit `docs(...)` or with task 4.

## Step 2 (next PR): the sweep and Node 24

6. **Sweep.** `src/admin/account-sweep.ts`: `sweepAccounts(ports, now)`
   counts uncounted accounts through `countAccount`, erases `boardMembers`
   orphans through `erasePlayer`. Pure spec, emulator spec. Scheduled
   trigger `accountSweep` (03:11 UTC) in `triggers/erasure.ts`.
   The game stays signed in while `deleteOwnAccount` erases (review of
   PR #3432): a write of its storage, presence or social services in that
   window can bring back a document or node the erasure already took. The
   1st-gen `onDelete` triggers clean that up in step 1; before they go,
   `runAccountDeletion` erases once more after `deleteUser` (the game
   signs out on the answer, so nothing writes after that), with an
   emulator spec.
   The ban removal moves after the Auth deletion (CodeRabbit on PR #3432,
   thread 4897842829): today `deleteAccount` deletes `bans/{uid}` and its
   mirror during the erasure, so an Auth deletion that fails afterwards
   leaves the account unbanned until its next ranked write or a retry.
   `runAccountDeletion` removes the uid's bans only once `deleteUser`
   succeeded, beside the second erasure; emulator spec for a failing
   `deleteUser` that keeps the ban. Step 2's PR closes that thread.
7. **Remove 1st gen.** Drop `countAccount`, `deletePlayerReplays`,
   `deletePlayerData`, `deletePlayerBoards` and the `v1` import;
   `main.spec.ts` checks every endpoint is `gcfv2`; doc comments of
   `erasePart` updated.
8. **Node 24.** `engines.node` 24, `package-json.spec.ts` rewritten, the
   Renovate rule removed, `CLAUDE.md` Node 22 paragraph rewritten.
9. Release, watch the deploy, issue to `done`.
