# Plan: angular-examples stops hosting Bacteria Wars, step 1 (#3368)

Spec: `docs/specs/3368-angular-examples-stop-hosting-bacteria-wars-bacteria-game-remote-as-a-native-federation-remote.md`.
Branch `3368-stop-hosting-bacteria-wars`, one PR "Part of #3368".

1. **Redirect of old URLs, test first.**
   `apps/angular-examples/src/app/core/game-site-redirect.spec.ts`: the
   mapping `gameSiteUrl(shellUrl)` (`/bacteriaGame` → site root, rest of the
   path, query and fragment kept, `/bacteriaGameX` not matched) and the route:
   a navigation to `/bacteriaGame/watch/abc?lang=de#friend=x` calls the
   injected `LEAVE_FOR_URL` with the mapped URL and activates nothing.
   Then `game-site-redirect.ts`: `GAME_SITE_URL`, `gameSiteUrl`, a
   `UrlMatcher` consuming `bacteriaGame/**`, a `canActivate` that calls
   `LEAVE_FOR_URL` (default `document.location.replace`) and returns `false`,
   and `GAME_SITE_REDIRECT_ROUTE`; `app-routing.ts` puts it before
   `DEFAULT_APP_ROUTE` and drops the `bacteriaGame` entry of `APP_ROUTES`.
   Commit `feat(angular-examples): …` with spec and plan.
2. **Manifests and federation tooling.** Spec
   `apps/angular-examples/src/federation-manifests.spec.ts` (both manifests
   list exactly the two remotes), red; then remove the game from both
   manifests, the alias `bacteria-game-remote/Routes` from
   `tsconfig.base.json`, the remote from `serve-all` and from
   `tools/federation/shared-singletons/project.json`. Run
   `npx nx test angular-examples` and
   `node --test tools/federation/shared-singletons/shared-singletons.spec.mjs`.
3. **Nav entry: external link in a new tab.** Spec in
   `nav-item.component.spec.ts` (an `href` renders a plain link with
   `target="_blank"`, `rel="noopener"` and `open_in_new`, no `routerLink`)
   and in the side nav / about specs; then `external-links.ts` (typed list,
   Bacteria Wars from `GAME_SITE_URL`), `NavItemComponent` input `href`,
   side nav and about render the list after the routes.
4. **Shell-only leftovers.** `app.component.scss` loses `--stage-top`,
   `styles.scss` the game's faces, `reload-on-stale-bundle.spec.ts` uses
   `/fourierAnalysis`, `src/sitemap.xml` loses `/bacteriaGame`
   (`seo.service.spec.ts` stays green).
5. **Privacy policy.** `privacy.component.spec.ts` first (two remote hosts,
   no Firebase Hosting for the game, no section 8 game text, English summary),
   then `privacy.component.html` sections 2, 7, 8 and the summary.
6. **e2e.** `apps/angular-examples/e2e/bacteria-wars-redirect.spec.ts`: the
   game's host intercepted with `page.route`; the three URLs of acceptance 3
   end on the mapped URLs; a `/home` load requests no game `remoteEntry.json`;
   the nav entry links the game's site in a new tab.
7. **Docs.** `CLAUDE.md`, `libs/features/lazy/bacteria-game/README.md`,
   `docs/bacteria-game/design-ideas.md`.
8. **Checks before each commit:** `npx nx format:write`,
   `npx nx affected -t lint,lint-templates,test,typecheck-specs`, the shell's
   production build (`npx nx build angular-examples`, budgets and
   `check-lazy-shaders`), the e2e of `angular-examples` on a free port
   (learnings L899, L803), all in the background (L634).

---

# Plan, step 2 (Part of #3368)

One PR, `Part of #3368` (the issue closes by hand after the deploy). Each
task is test first where it changes behaviour.

1. **Lib: drop `onGameSite`.** Specs first: `main-menu.component.spec.ts`
   (gallery by relative path, not external; admin link for the owner without
   support options), `film-catalog` / `film-screen` specs (sources on
   `/videos/`), `intro-film` spec (due without support options),
   `display-settings` spec (switch always shown). Then remove `onGameSite`
   from `support/game-support.ts` and its callers, `filmSources`' `onSite`
   parameter, `--stage-top`, and reword the shell comments of the lib
   (`support/`, `analytics/`, `storage/`, `i18n/`, `play-in-progress.ts`,
   `achievement-icon.component.ts`, `main-menu.component.scss`) and the
   specs' "inside the shell" names. Commit
   `refactor(feat-lazy-bacteria-game): drop the in-shell branches (#3368)`.
2. **App: plain Angular app.** `main.ts` takes `bootstrap.ts`' content;
   `entry.component.ts` → `app.component.ts` (`AppComponent`);
   `remote-entry/entry.routes.ts` → `game.routes.ts` (`gameRoutes`, without
   `provideGameTexts`) with `game.routes.spec.ts`; `app.routes.ts`,
   `app.config.ts`, `release.ts` comments; `project.json` as the spec says;
   `federation.config.js` and its `tsconfig.editor.json` entry go;
   `.codecov.yml` and `release-affected.test.mjs`
   (`bacteria-game-remote:esbuild` in place of `build-federation`). Checks:
   `npx nx test bacteria-game-remote`, `npx nx build bacteria-game-remote`
   (budgets, `ngsw.json`), `npx nx test tools`. Commit
   `refactor(bacteria-game-remote): build as a plain Angular app (#3368)`.
3. **`check-lazy-admin.mjs`.** Test first (`check-lazy-admin.test.mjs`:
   plain-build fixtures, a leak through a static import fails, a dist
   without `src/main.ts` exits 2), then the script. Run it on the real build.
   Same commit as task 2 or `refactor(tools): …`.
4. **Hosting header.** Remove `Access-Control-Allow-Origin`; adjust any spec
   that reads the headers (`apps/bacteria-wars-functions/src/site/hosting.spec.ts`).
5. **`workspace-federation.js`.** Build `angular-examples`,
   `fourier-analysis-remote` and `shader-examples-remote` in production
   before and after, compare `importmap.json` / `remoteEntry.json`; remove
   the game's skip entries and comments. Commit `refactor(tools-federation): …`.
6. **Privacy policy.** `privacy.component.spec.ts` first (no "eingebettet" /
   "embedded" sentences), then the HTML. Commit
   `docs(bacteria-game-remote): …`.
7. **Docs.** Root `CLAUDE.md`, lib `README.md` and `CLAUDE.md`, ADR 0012 note.
8. **Before each commit:** `npx nx format:write`,
   `npx nx affected -t lint,lint-templates,test,typecheck-specs` (in the
   background, L634); the game's e2e against `serve-e2e` once at the end.
9. **After the merge:** watch the CI/CD run on `main`, check the live site
   (acceptance 8) with Playwright, file the manual step for the Firebase Auth
   domain, comment the result on #3368 and set `status:done`.
