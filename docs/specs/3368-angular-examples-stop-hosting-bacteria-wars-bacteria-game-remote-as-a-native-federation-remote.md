# angular-examples: stop hosting Bacteria Wars as a native federation remote (#3368)

## Goal

The shell `angular-examples` no longer runs Bacteria Wars inside its pages. The
game lives on its own site, `bacteria-wars.wolsok.de` (and in the Android app,
a TWA on that site). A page load of the shell fetches nothing from the game's
host any more, and every old shell URL of the game leads to the game's site.

## Steps

The issue is delivered in two PRs, each "Part of #3368" (manager's guideline
G9, decided in grilling round 1, request 2233):

1. **This PR: the shell stops loading the remote.** `bacteria-game-remote`
   keeps its federation build, its `exposes` and its `remoteEntry.json`
   unchanged: the shell has a service worker, and a shell cached before this
   release still loads `/bacteriaGame` through federation until it updates.
   After step 1 is deployed, the issue goes back to `status:create-spec`.
2. **Next PR, after step 1 is deployed:** `bacteria-game-remote` becomes a
   plain Angular app (no `federation.config.js`, `remote-entry/`,
   `initFederation`, the `remoteEntry.json` CORS header, the exposed-`Routes`
   part of `check-lazy-admin.mjs`), and the game lib drops its "inside the
   shell" branches (the absolute gallery link, the hidden support and
   analytics, `--stage-top`, the shell wording in comments and the sentence
   about being embedded in the game's own privacy policy). Its own spec.
   After it ships, the user removes `angularexamples.wolsok.de` from the
   authorized domains of Firebase Auth in the project `bacteria-wars` (a
   manual step, not before step 2).

The project keeps its name `bacteria-game-remote` in both steps: renaming it
touches CI, deploys, Firebase configs and docs for no visible gain.

## Decisions (step 1)

- **No federation of the game in the shell.** `bacteria-game-remote` leaves
  both manifests (`federation.manifest.json`, `federation.manifest.prod.json`),
  the shell's route `bacteriaGame` with its `loadRemoteModule` goes, and so
  does the path alias `bacteria-game-remote/Routes` in `tsconfig.base.json`,
  which only the shell's type import used. `federation-shared-singletons`
  drops the remote from `implicitDependencies` and from its `dependsOn` on
  `build-federation`: its spec already requires the manifests and the
  implicit dependencies to name the same remotes. `serve-all` serves the
  shell, `fourier-analysis-remote` and `shader-examples-remote` only.
- **Old URLs redirect to the game's site, path, query and fragment kept.**
  A hidden shell route (outside `APP_ROUTES`, so neither in the navigation
  nor in the sitemap) matches `/bacteriaGame` and everything below it and
  replaces the location with `https://bacteria-wars.wolsok.de/<rest>?<query>#<fragment>`
  (`location.replace`, so the shell URL leaves no history entry). Invite and
  ghost links shared from inside the shell (`/bacteriaGame#friend=…`,
  `#ghost=…`) keep working, since the game reads the same fragments on its
  own site. No CloudFront redirect: the shell is an SPA on S3/CloudFront, and
  only the client sees the fragment. The URL mapping is a pure function with
  its own spec; the guard only calls it and leaves.
- **The nav entry becomes an external link, opened in a new tab** (grilling
  round 2, request 2235, decided by the user). The side nav and the home
  page's "Experiments" list keep a "Bacteria Wars" entry that links to
  `https://bacteria-wars.wolsok.de` with `target="_blank"` and
  `rel="noopener"`, marked with the `open_in_new` icon, subtitle "Its own
  site". It is no route: a small typed list of external entries
  (`EXTERNAL_LINKS`: link text, subtitle, URL) next to `APP_ROUTES`, which
  both lists render after the routes, and `NavItemComponent` takes an
  `href` input for them, rendering a plain `<a>` without `routerLink`. The
  site's URL is one constant, `GAME_SITE_URL`, shared with the redirect.
- **Shell-only code for the hosted game goes:**
  - `--stage-top` in `app.component.scss` (#3367): nothing in the shell reads
    it any more; the game's stage defaults to `0px` on its own site.
  - The game's Fontsource faces in the shell's `styles.scss` (Atkinson
    Hyperlegible, Bricolage Grotesque, Cookie): only the game's menus used
    them. The packages stay, the game imports them itself.
  - `reload-on-stale-bundle.ts` stays (the two remaining remotes still
    release independently); its spec's example path becomes `/fourierAnalysis`.
- **Privacy policy of the shell** (`src/app/legal/privacy/`): section 2 names
  the two remaining remote hosts (fourier-analysis and shader-examples, both
  AWS) whose index files the browser fetches on every visit, not three, and
  no longer Firebase Hosting for the game; section 7 drops "Bacteria Wars
  eingeschlossen"; section 8 becomes "Die Experimente" (anchor
  `de-experiments`): the "Bacteria Wars" entry opens the game's own site in a
  new tab, where its own policy applies. The English summary follows. The
  Google Tag Manager / Angulartics2 description stays as it is (the user's
  decision). Its spec checks the new texts.
- **Game data saved inside the shell stays behind, no migration** (request
  2237). While the game ran inside the shell it kept its local progress,
  settings and replays (and its sign-in) under the shell's origin; browsers
  keep storage per origin, so a player who only played inside the shell does
  not find that local progress on the game's site (cloud saves of signed-in
  players are not affected). Carrying it over would need the game to import
  it, a change to the game this step excludes. Sections 3 and 8 of the
  shell's privacy policy and its English summary say that this data stays in
  the browser until the visitor deletes it, and that the shell no longer
  reads or sends it.
- **Sitemap and SEO:** `/bacteriaGame` leaves `src/sitemap.xml`; the shell's
  home description already speaks of Module Federation demos in general and
  stays true (two remotes remain).
- **Docs:** `CLAUDE.md` (Native Federation: what the shell loads, the films
  and fonts lines, `serve-all`'s ports, the privacy line in SEO & Sitemaps),
  the game lib's `README.md` (the shell domain stays an authorized domain
  until step 2) and `docs/bacteria-game/design-ideas.md` (no longer served
  under `/bacteriaGame`).

## Non-goals

- Changing how `fourier-analysis-remote` or `shader-examples-remote` are
  federated.
- Gameplay changes; any change inside `bacteria-game-remote` or the game lib
  (step 2).
- Renaming `bacteria-game-remote`.

## Acceptance (step 1)

1. Neither federation manifest lists `bacteria-game-remote`; a unit spec of
   the shell keeps both at exactly `fourier-analysis-remote` and
   `shader-examples-remote`.
2. A page load of the shell (`/home`) requests no `remoteEntry.json` of the
   game (e2e: no request to the game's dev port or host).
3. Opening `/bacteriaGame`, `/bacteriaGame/watch/abc?lang=de` and
   `/bacteriaGame#friend=xyz` in the shell ends on
   `https://bacteria-wars.wolsok.de/`, `…/watch/abc?lang=de` and
   `…/#friend=xyz` (unit spec of the mapping; e2e with the game's host
   intercepted, no real network).
4. The side nav and the home page's list show "Bacteria Wars" as a link to
   `https://bacteria-wars.wolsok.de` that opens in a new tab
   (`target="_blank"`, `rel="noopener"`); unit specs and e2e.
5. `/fourierAnalysis` and `/shaderExamples` still load through federation:
   the production manifest still lists both hosts, and a run with both
   remotes served loads them inside the shell (checked by hand with
   Playwright before the merge request; the shell's e2e serves no remotes).
6. `bacteria-wars.wolsok.de` and the Android TWA are untouched: no code of
   `bacteria-game-remote`, the game libs or the Android app changes (the game
   lib's `README.md` changes as docs only, see Docs).
7. `--stage-top` and the game's faces are gone from the shell; the shell's
   privacy policy names only the two remaining remote hosts; `/bacteriaGame`
   is gone from the sitemap (`seo.service.spec.ts`).

## Open questions

None: grilling rounds 1 and 2 (requests 2233, 2235) settled them.

---

# Step 2: `bacteria-game-remote` becomes a plain Angular app

Step 1 (PR #3369) is live since release v74.212.0: no shell loads the game
any more, and shells cached before it reload once their service worker
updates. Step 2 removes what still serves the hosted mode, in the app and in
the game lib.

## Goal (step 2)

`bacteria-game-remote` builds and serves with Angular's own builders only,
exposes nothing, and serves no `remoteEntry.json`. The game lib has no
branch left for running inside another app.

## Decisions (step 2)

- **Plain Angular build.** `federation.config.js` goes, and with it the
  targets `build-federation`, `build-federation-e2e` and `serve-original`.
  The `esbuild` target (`@angular/build:application`) keeps its name and its
  options, minus the polyfill `es-module-shims`. `build` stays an
  `nx:run-commands` after `esbuild`: in production it runs
  `check-lazy-admin.mjs` only; the second `ngsw-config` run goes, since
  without the federation builder Angular's own `ngsw.json` already hashes
  the final output. `serve` and `serve-emulator` become
  `@angular/build:dev-server` targets on port 4202 (`esbuild:development`,
  `esbuild:emulator`). The e2e build becomes the target `esbuild-e2e`:
  `esbuild`'s options with what it took from `production` (environment
  replacement, service worker, output hashing, its own output folder), kept
  equal by `src/e2e-build.spec.ts`; `build-e2e` goes, and `serve-e2e`
  depends on `esbuild-e2e`. (An `e2e` configuration of `esbuild` does not
  work: Nx hands a dependency the configuration a task was started with,
  not the one it resolved by default.) The project keeps its
  name; its tag `type:remote` goes (nothing depends on it, and
  `.oxlintrc.json` keeps the tag for the other remotes).
- **One start file.** `main.ts` bootstraps the app directly (the content of
  `bootstrap.ts`, which goes): no `initFederation`, no async boundary.
  `RemoteEntryComponent` (`entry.component.ts`) becomes `AppComponent`
  (`app.component.ts`), selector unchanged.
- **The game's route.** `src/app/remote-entry/entry.routes.ts` moves to
  `src/app/game.routes.ts` (`gameRoutes`). It keeps `provideGameCloud` on the
  route, so the privacy, legal and watch pages still load no game cloud (the statistics start Firebase Analytics app-wide only with a saved consent); it
  drops its own `provideGameTexts`, which the app config already provides
  for every page. `entry-routes.spec.ts` becomes `game.routes.spec.ts` and
  checks that the route provides the game cloud.
- **Hosting.** `firebase.bacteria-game-remote.json` drops the header
  `Access-Control-Allow-Origin: *` on `**`: it let the shell fetch the
  remote's files across origins, and the game's own pages, the functions'
  pages and the Android app all load from the same origin. `Cache-Control`
  stays. A shell cached before step 1 that has not updated since still asks
  for `remoteEntry.json` once; its `initFederation` failure is caught in its
  `main.ts`, it boots without the game and its service worker updates it.
- **`check-lazy-admin.mjs`.** It inspects what a plain build loads at start:
  `index.html`'s scripts and their static imports, no shared bundles, no
  exposed `Routes`, no crossing of `main`'s `import()`. Its sanity check
  becomes: some inspected script holds `src/main.ts` (exit 2 otherwise). The
  helper `eager-sources.mjs` keeps its options for `check-lazy-shaders.mjs`.
  Its test builds its fixtures as a plain build.
- **`workspace-federation.js`.** The skip entries that exist only for the
  game (`@wolsok/feat-lazy-bac-game` and its entries, the engine and its
  entries, `feat-bacteria-rendering`, `feat-bacteria-sound`,
  `feat-shared-bacteria-art`) and the comments about the game go. No
  remaining federated app imports them, so `ignoreUnusedDeps` already prunes
  them: the shell's and both remotes' `importmap.json` and `remoteEntry.json`
  stay byte-equal (checked before and after with production builds).
- **The lib drops its in-shell branches.** `onGameSite()` goes: its callers
  act as on the game's own site, always:
  - the main menu links the matches of the day by the relative
    `galleryPath`, never as an external tab, and shows the admin link to the
    owner without a site check;
  - the films load from the site's own `/videos/` (`filmSources` loses its
    `onSite` parameter and the `GAME_SITE_URL` origin);
  - the intro film is due without a site check, and Settings always shows its
    switch.
    `GAME_SUPPORT` stays optional (null: no tips, ads or install offer), as a
    plain option of the lib for specs and builds without support, but its
    comments and the specs no longer speak of a shell. `--stage-top` goes from
    `bacteria-game.component.scss` (`height: max(30rem, 100dvh)`), and the
    comments, `README.md` and `CLAUDE.md` of the lib describe one app. The
    named Firebase app `gameFirebaseApp` keeps its name: its sign-in and
    offline cache are stored under it, and a rename would sign every player out.
- **Privacy policy of the game** (`src/app/privacy/`): the sentences about
  playing the game embedded in another site (sections on hosting, films,
  Sentry, analytics, and their English summary) go. Its spec checks they are
  gone.
- **Docs.** The root `CLAUDE.md` (Native Federation: the game is no remote
  any more, `build`/`esbuild` of the game, `check-lazy-admin`, the
  `remote-entry/` rule names only the two remotes, `serve` of the game), the
  game lib's `README.md` and `CLAUDE.md`, ADR 0012's mention of
  `remote-entry/` (a note that the route file moved).
- **Budgets.** The game's budgets stay. A plain build bundles every package
  into the app's own chunks; if a script budget moves by more than its warning
  the baseline moves in a commit of its own (`perf(bacteria-game-remote): …`)
  with the numbers in the PR body.
- **After the deploy (manual step for the user):** remove
  `angularexamples.wolsok.de` from the authorized domains of Firebase Auth in
  the project `bacteria-wars`; the lib's `README.md` then names only the
  game's domain.

## Non-goals (step 2)

- Renaming `bacteria-game-remote`, its Firebase site or its tags beyond
  `type:remote`.
- Gameplay changes, and anything in the Android app.
- Changing how `fourier-analysis-remote` and `shader-examples-remote` are
  federated.
- Moving the game cloud's providers from the route into the app config.

## Acceptance (step 2)

1. `bacteria-game-remote` has no `federation.config.js`, no
   `src/app/remote-entry/`, no `bootstrap.ts`; its `project.json` names no
   `@angular-architects/native-federation` executor, and `main.ts` imports
   nothing from it.
2. The production build (`npx nx build bacteria-game-remote`) passes its
   budgets and `check-lazy-admin.mjs`, writes no `remoteEntry.json` or
   `importmap.json`, and its `ngsw.json` lists the hashed files of the build
   (the service worker spec stays green).
3. `firebase.bacteria-game-remote.json` sends no
   `Access-Control-Allow-Origin` header.
4. The game's e2e (`npx nx e2e bacteria-game-remote`) passes against the
   plain build (`serve-e2e`), and `npx nx serve bacteria-game-remote` serves
   the game on port 4202.
5. `onGameSite` and `--stage-top` are gone from the game lib; the main menu
   links the gallery by its relative path and films load from `/videos/`
   (unit specs).
6. The shell's and both remotes' `importmap.json` and `remoteEntry.json` are
   unchanged by the `workspace-federation.js` edit.
7. The game's privacy policy no longer mentions playing the game embedded in
   another site.
8. After the deploy: `https://bacteria-wars.wolsok.de/` serves the new
   `index.html` (the deploy's `check-live-index`), loads the game without
   console errors, `/remoteEntry.json` is no federation file any more, and
   `/privacy`, `/impressum`, `/watch/…` and `/replays` still load.

## Open questions (step 2)

None beyond the approval of this spec.
