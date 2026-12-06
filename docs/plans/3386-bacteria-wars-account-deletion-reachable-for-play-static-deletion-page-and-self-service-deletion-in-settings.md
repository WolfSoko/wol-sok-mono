# Plan: Bacteria Wars account deletion ([#3386](https://github.com/WolfSoko/wol-sok-mono/issues/3386))

Spec: [docs/specs/3386-bacteria-wars-account-deletion-reachable-for-play-static-deletion-page-and-self-service-deletion-in-settings.md](../specs/3386-bacteria-wars-account-deletion-reachable-for-play-static-deletion-page-and-self-service-deletion-in-settings.md)

1. **Account deletion in the account port, test first.**
   - Files: `storage/game-account.ts` (`DeleteOutcome`, the abstract
     `deleteAccount`), `firebase-game-account.ts`, `device-account.ts`,
     `testing/fake-game-account.ts`, and `testing/fake-firebase-auth.ts`
     (`reauthenticateWithPopup` and `deleteUser` mocks).
   - Tests: `firebase-game-account.spec.ts` covers Google re-authentication
     followed by deletion, a cancelled popup, a guest, `requires-recent-login`,
     and a new guest after the deletion.
   - Commit `feat(feat-lazy-bacteria-game): delete the player's account through the game account`.
2. **`SignIn.deleteAccount`, test first.**
   - `guest/sign-in.service.ts` gets `deleteAccount()` and an `outcome`
     signal; `sign-in.service.spec.ts` tests it.
   - Commit with step 3.
3. **Settings page Account with the Danger zone, test first.**
   - `flow/stage-screens.ts` (`'account'`), `settings-pages.ts`
     (`offeredPages(statsAvailable, cloud)`), and a new
     `menu/settings/account-settings.component.ts`.
   - `settings.component.ts`/`.html` and the texts in
     `i18n/texts/{de,en}/settings.ts`.
   - Specs for `settings-pages`, the component (two-step confirmation, every
     outcome's message, the guest note) and `settings.component.spec.ts`.
   - Commit `feat(feat-lazy-bacteria-game): delete the account from a danger zone in the settings`.
4. **Static deletion page, test first.**
   - `apps/bacteria-game-remote/src/delete-account.spec.ts` (red), then
     `src/delete-account.html` and its asset entry in `project.json`.
   - The rewrite in `firebase.bacteria-game-remote.json` with
     `site/hosting.spec.ts`, and `"!/delete-account"` in `ngsw-config.json`
     with `service-worker.spec.ts`.
   - `sitemap.xml` with `sitemap.spec.ts`.
   - Privacy section 12 in German and English with
     `privacy.component.spec.ts`, and the `CLAUDE.md` SEO line.
   - Commit `feat(bacteria-game-remote): serve a static account deletion page for Play`.
5. **Checks.**
   - `npx nx format:write`, then
     `npx nx affected -t lint,lint-templates,test,typecheck-specs` (in the
     background).
   - Build `bacteria-game-remote` once and check that `dist/.../delete-account.html`
     exists.
6. **PR** to `main` with spec, plan and code, `Closes #3386`, the acceptance
   list, and the Play Console manual step.
