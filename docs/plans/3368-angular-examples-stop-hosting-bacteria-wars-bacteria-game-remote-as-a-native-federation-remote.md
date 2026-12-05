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
