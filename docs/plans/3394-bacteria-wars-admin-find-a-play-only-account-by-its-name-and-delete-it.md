# Plan #3394: find a Play-only account by its name and delete it

Spec: `docs/specs/3394-bacteria-wars-admin-find-a-play-only-account-by-its-name-and-delete-it.md`.
One PR, `Closes #3394`. Every task is test first; before each commit
`npx nx format:write`, lint and the tests of the touched projects.

1. **Contract** (`libs/features/bacteria-engine`, `state/cloud/`).
   `admin-commands.ts`: types `accounts.find` (`args.prefix`,
   `NAME_PREFIX_MAX`) and `player.delete` (destructive);
   `records/found-accounts.ts`: `FoundAccounts`, `foundAccountsOf`,
   `parseFoundAccounts`. Specs beside them, exports through `/cloud`.
   Commit `feat(feat-shared-bacteria-engine): ...`.
2. **Erasure** (`apps/bacteria-wars-functions`). `erasure/delete-account.ts`:
   `deleteOwnPlayer`, `deletePlayerForOwner` and their ports, taken out of
   `delete-own-account.ts`; `ErasureContext.runningCommand` and the second
   array field in `eraseListed` and `PLAYER_DATA`. Specs:
   `erasure.emulator.ts`, `player-data.spec.ts`; the existing
   `delete-own-account.emulator.ts` stays green unchanged.
3. **Commands.** `admin/find-accounts.ts` (pure selection, spec), both types
   in `admin/command.ts`, wiring in `triggers/admin.ts` with the deletion's
   ports shared in `runtime.ts`; `admin.emulator.ts`, `main.spec.ts`
   snapshot. Commit `feat(bacteria-wars-functions): ...` with task 2.
4. **Rules** (`apps/bacteria-game-remote/firestore.rules`, `rules-test`).
   Commit `feat(bacteria-game-remote): ...`.
5. **Admin area** (`libs/features/lazy/bacteria-wars-admin`).
   `AdminCommandsService.findAccounts`; `accounts/found-accounts.component`;
   the button in Profiles, "Delete account" in the player view, the dialog's
   warning, texts in both languages. Specs for each.
   Commit `feat(feat-lazy-bacteria-wars-admin): ...`.
6. **Docs.** ADR 0012 (command table, functions table), `CLAUDE.md`
   (erasure paragraph). Then review, a look at the running admin views, and
   the acceptance list in the PR.
