# Spec: legal pages for fourier-analysis.wolsok.de and shader-examples.wolsok.de

Issue: [#3355](https://github.com/WolfSoko/wol-sok-mono/issues/3355), follow-up of [#3254](https://github.com/WolfSoko/wol-sok-mono/issues/3254).

## Goal

The two Native Federation remotes the shell `angular-examples` loads,
`fourier-analysis-remote` (fourier-analysis.wolsok.de) and
`shader-examples-remote` (shader-examples.wolsok.de), are also reachable as
standalone sites. A visitor there finds no privacy policy and no legal notice.
After this change every page of both standalone sites links to a privacy
policy and a legal notice that cover what the site does.

## Owner's direction

The handover note says: "Use the existing legal pages of wolsok.de". So the
standalone sites get no pages of their own and no redirect; they link to
`https://wolsok.de/privacy` and `https://wolsok.de/impressum` (the portfolio's
pages), and those pages are widened to cover the two sites.

## Non-goals

- No legal pages inside the remotes, no redirect of their index pages.
- No change to the shell's `/privacy` and `/impressum`: they already describe
  what the remotes do inside the shell (#3254).
- No change to what the remotes do (Firebase Auth, Firestore, microphone).
- No new routes, so no sitemap or SEO changes (the standalone sites carry no
  sitemap today; making them indexable is not part of this issue).

## Decisions

1. **Links, not copies.** One privacy policy and one legal notice of the owner
   (wolsok.de) serve the portfolio and the two experiment sites. Reason: the
   owner asked for it, and two more copies of legal text would drift.
2. **A shared component `wolsok-legal-links`** in `@wolsok/shared-legal`
   (`libs/shared/legal`, tag `shared`) renders a small footer `<nav>` with the
   two links; their URLs are one constant, `OWNER_LEGAL_PAGES`, next to
   `SITE_OWNER`. Reason: both remotes need the same footer; the URLs live
   where the owner's other legal data lives. Labels are English
   ("Privacy policy", "Legal notice"), the remotes' page language
   (`lang="en"`). Links open in the same tab.
3. **Only the standalone bootstrap component shows it.** Each remote's
   `src/app/entry.component.ts` (the component `bootstrap.ts` starts, never
   used by the shell, which loads only `remote-entry/entry.routes.ts`) renders
   `<router-outlet />` followed by the footer. Inside the shell nothing
   changes; the shell's own footer already links its pages.
4. **wolsok.de's privacy policy gets a section on the two sites**, between
   "Links" and "Deine Rechte" (which becomes 6), and its intro names them.
   It covers, for standalone visits:
   - hosting on Amazon Web Services / CloudFront (as for wolsok.de),
   - shader-examples: Firebase Authentication starts when the shader page
     opens (to read the sign-in state; no sign-in button there), in Safari and
     on mobile with the hidden frame from `angularexamples-b69f4.firebaseapp.com`;
     the bundled shaders are read from Cloud Firestore; nothing is written;
     Google Ireland as provider, EU-US Data Privacy Framework,
   - fourier-analysis: microphone only on request, stays on the device; the
     empty p5 translation in local storage (`skipP5TranslationDownload`), and
     the jsDelivr fallback when storage is blocked,
   - fonts served by the sites themselves.
     The English summary gains the same in short. The date ("Stand") moves to
     the day of the change.
5. **wolsok.de's legal notice names the two sites** in its first line
   ("für die Seiten wolsok.de, fourier-analysis.wolsok.de und
   shader-examples.wolsok.de"), and its English part likewise if it names the
   site.
6. The shared lib is already shared by the shell (its legal pages import it),
   so the remotes' new import keeps `federation-shared-singletons` green.

## Acceptance

1. Opening fourier-analysis.wolsok.de or shader-examples.wolsok.de standalone,
   every page shows links "Privacy policy" → `https://wolsok.de/privacy` and
   "Legal notice" → `https://wolsok.de/impressum` (unit spec of each entry
   component, and the remotes' e2e).
2. wolsok.de/privacy names both domains and describes Firebase
   Authentication and Cloud Firestore on shader-examples and the microphone
   and p5 storage on fourier-analysis, in German and in the English summary
   (portfolio privacy spec).
3. wolsok.de/impressum names both domains (portfolio impressum spec).
4. The shell still loads both remotes in production: the remotes' routes
   (`remote-entry/entry.routes.ts`) are unchanged, the shell's production
   build and `federation-shared-singletons:test` pass, and the shell's
   remote pages show no second footer.
5. Lint, tests, spec typecheck and builds of the affected projects pass.

## Open questions

None; the owner's note settles the choice of option.
