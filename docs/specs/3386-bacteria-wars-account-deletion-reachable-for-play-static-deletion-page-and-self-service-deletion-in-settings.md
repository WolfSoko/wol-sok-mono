# Spec: Bacteria Wars account deletion, for Play and in the game ([#3386](https://github.com/WolfSoko/wol-sok-mono/issues/3386))

## Goal

1. Play Console checks the game's account deletion URL, and that check fails:
   the game's only page about deletion is `/privacy`, an Angular route that
   shows nothing without JavaScript. A **static page, `/delete-account`**, says
   how to delete the account and what that deletes, and it answers without any
   script.
2. Today a player can delete their account only by email (privacy policy,
   section 12). A **"Danger zone" on a new settings page, Account**, deletes the
   signed-in player's Firebase Auth account from inside the game. Deleting the
   Auth account fires the `auth.user().onDelete` erasure that is already in
   place (`erasePart` for account, social and replays, `PLAYER_DATA`), so no
   function changes.

## Non-goals

- Crashlytics (#3382) and App Check (#3383).
- Changing the server-side erasure. It already runs on every Auth deletion.
- An analytics event for the deletion. It would need a new catalog entry, an
  update to `docs/analytics.md` and to privacy section 11, and it measures
  nothing worth knowing.
- Entering the URL in Play Console. Only the owner can do that, so it is filed
  as a manual step once the page is live.

## Decisions

### Static page

- **One self-contained file, `apps/bacteria-game-remote/src/delete-account.html`**,
  shipped as an asset (`project.json`) and served at `/delete-account` through a
  Hosting rewrite `{ "source": "/delete-account", "destination": "/delete-account.html" }`,
  placed before the SPA catch-all.
  - Why a file and not the `publicSite` function: a file needs no function,
    has no cold start and no deploy order, and Hosting serves it even when the
    functions are down.
  - Why the rewrite: it gives a clean URL without `cleanUrls`, which would
    change how every `.html` path is served.
  - `hosting.spec.ts` (functions app) keeps the rewrite's place.
- **No `<script>`, inline CSS only.** The CSS uses the game's colours and the
  self-hosted faces under `/fonts`, as `site/layout.ts` does.
- **German first, then English**, as the privacy page orders them, with
  `lang` set per section and anchors `#de` and `#en`.
- **Content, as Play's policy asks**:
  - the game's and the developer's name;
  - the steps in the game: Settings → Account → Delete account;
  - the email way (`mailto:` the owner's address, with the subject the privacy
    page uses), for anyone who can no longer open the game;
  - what is deleted, what is kept and for how long: replays stay anonymised
    until they expire; a hashed ban marker is kept for up to two years; a
    guest's data is deleted after 90 idle days anyway;
  - a link to privacy section 12 (`/privacy#de-loeschen`, `/privacy#en-delete`).
- **The email address must match `SITE_OWNER.email`.** A static file cannot
  import it, so its spec compares the two. The same spec checks that the page
  has no script, has both languages, has a canonical URL, names the settings
  path, and links privacy section 12.
- **Indexed:** the page is listed in `sitemap.xml`. `sitemap.spec.ts` accepts,
  beside the routes, the static pages it names (`/delete-account`).
- **The service worker leaves it to the network**: `"!/delete-account"` goes
  into `navigationUrls` (`service-worker.spec.ts`). Without that, the
  installed PWA would answer the path with `index.html`.
- `Cache-Control` stays the `no-cache` that `**` already sets.

### Danger zone

- **A new settings page `account`** (icon `manage_accounts`, title "Konto" /
  "Account"), offered only where the game has a cloud account
  (`GameAccount.cloud`). Privacy stays as it is: it holds only the statistics
  switch.
- **What the page shows:** a "Danger zone" section, with a short text on what
  deletion removes (progress, profile, friends, board entries; replays stay
  anonymised), and a button **"Delete account"**.
  - The button asks once more inside the page, with "Delete for good" and
    "Cancel". That is a two-step confirmation rather than a `MatDialog`, since
    a dialog over the stage's panel would need its own focus handling.
  - For a guest, the text adds that a guest account also deletes itself after
    90 idle days.
- **`GameAccount.deleteAccount(): Promise<DeleteOutcome>`**, where
  `DeleteOutcome` is `'deleted' | 'cancelled' | 'wrong-account' | 'sign-in-again' | 'failed'`.
  - **Firebase:** a user signed in with Google re-authenticates first, with
    `reauthenticateWithPopup(user, GoogleAuthProvider, popups)`. A closed
    popup means `'cancelled'`, another Google account picked in it
    (`auth/user-mismatch`) `'wrong-account'`. Then `deleteUser(user)`.
  - A guest or a Play-only account (no provider) calls `deleteUser` directly.
    `auth/requires-recent-login` maps to `'sign-in-again'`. A guest is asked
    to sign in with Google in the profile (which links Google to the
    account, so the popup can confirm it) and to try again, or to use the
    email way. A Play-only account is sent to the email way and
    `/delete-account`: the profile offers the Google sign-in only to guests,
    and restarting the Android app renews no session, since the Play Games
    handover keeps a session of the same account (reviews of PR #3389).
  - The device account (no cloud) answers `'failed'`; the page is never
    offered there.
  - After a deletion the auth state turns null and the account signs in a new
    guest, exactly as after a sign-out: the game goes on from the start.
- **`SignIn.deleteAccount()`** returns the outcome (null while another auth
  action runs); the page keeps it, so a later visit shows no old message.
  It runs inside `whileBusy` (one auth action at
  a time).
- **Texts** go into the game's dictionaries in German and English
  (`settings.account.*`, `settings.overview.account`).

### Privacy policy

- Section 12 (German and English) names the in-app way first (Settings →
  Account → Delete account, for guests too), then the email way for anyone
  who can no longer sign in. It also links `/delete-account`.
  `privacy.component.spec.ts` checks both languages.

### Docs

- `CLAUDE.md` (SEO, bacteria-game-remote) names the static page, its rewrite
  and its service worker exclusion.

## Acceptance

1. `curl -s https://bacteria-wars.wolsok.de/delete-account`, once deployed,
   answers 200 with the full deletion text in its HTML and no `<script>`.
   `delete-account.spec.ts` checks the file, and `check-live-index` is
   unaffected.
2. `hosting.spec.ts`, `service-worker.spec.ts` and `sitemap.spec.ts` cover
   the rewrite, the service worker exclusion and the sitemap entry.
3. A signed-in Google player opens Settings → Account → Delete account,
   confirms, re-authenticates in the popup, and the account is deleted, which
   fires the erasure triggers. Specs cover these cases with the fake Firebase
   SDK:
   - Google: re-authentication, then `deleteUser`;
   - a cancelled popup: nothing is deleted;
   - a guest: `deleteUser` with no popup;
   - `requires-recent-login`: the sign-in-again message;
   - a successful deletion: a new guest.
4. The settings overview offers Account only where the account is a cloud
   account.
5. Privacy section 12 names both ways, in German and English.
6. Manual, after the release: the owner enters
   `https://bacteria-wars.wolsok.de/delete-account` in Play Console (App
   content → Data safety → Data deletion), and Play's check passes.
7. `npx nx affected -t lint,lint-templates,test,typecheck-specs` is green.

## Open questions

- None that block the work. Whether guests get the button too: yes, because
  deleting an anonymous account is a plain `deleteUser`. If Firebase refuses it
  as a stale sign-in, the player gets the sign-in-again message.
