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
