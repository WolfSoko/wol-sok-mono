# Spec: angular-examples: privacy policy and legal notice on `@wolsok/shared-legal` ([#3254](https://github.com/WolfSoko/wol-sok-mono/issues/3254))

## Goal

angularexamples.wolsok.de gets a privacy policy (`/privacy`) and a legal
notice (`/impressum`) of its own, linked from the shell's footer on every
page. The policy names exactly what the shell processes today.

## Today

- `apps/angular-examples` has neither page and no link to one. The
  portfolio's policy (wolsok.de) says explicitly that the linked apps and
  experiments "laufen auf eigenen Domains und haben eigene Erklärungen", and
  the game's policy says it does not cover a page that embeds the game. So
  nothing covers the shell.
- What the shell processes (production build):
  - **Hosting**: AWS S3 + CloudFront (`angular-examples-cdk`, `SpaStack`,
    `eu-central-1`), no access logs configured. The remotes come from their
    own hosts (`federation.manifest.prod.json`): `fourier-analysis.wolsok.de`
    and `shader-examples.wolsok.de` (AWS, their `*-cdk` stacks) and
    `bacteria-wars.wolsok.de` (Firebase Hosting, Google). `initFederation`
    in `main.ts` fetches every remote's `remoteEntry.json` on every page
    load, so all three hosts see each visitor, not only those who open an
    experiment.
  - **Sentry** (`@wolsok/shared-error-reports`, since
    [#3236](https://github.com/WolfSoko/wol-sok-mono/issues/3236)): errors
    only; no tracing, Session Replay, sessions or feedback; no user, IP
    address, cookies, query or hash; id-like tokens and click breadcrumb
    attributes scrubbed; console breadcrumbs dropped. Same settings and
    wording basis as the game's policy, section 10.
  - **Firebase** (project `angularexamples-b69f4`, `provideDataAccess`,
    `AuthModule` of `@wolsok/feat-api-auth`): Google sign-in by popup
    (`AuthFacade.signin`), which gives the app uid, name, email and profile
    photo URL; the photo then loads from `lh3.googleusercontent.com` in the
    toolbar. Firebase Auth keeps the session in the browser (IndexedDB) and
    refreshes it with Google. `getAuth()` starts on every page load (the
    toolbar's `LoginComponent`), and its popup resolver loads the auth frame
    from `angularexamples-b69f4.firebaseapp.com` at once on Safari and mobile
    browsers. Firestore: the shader examples read the default shaders. No
    shader is written: `ShaderExamplesService` calls
    `ShaderCodeService.update` without `permanent`, so
    `ShaderCodeDataService.updateShader` is never reached (and
    `streamShaders` reads no user shaders either); edits stay in the tab.
  - **Google Tag Manager** (`index.html`, container `GTM-MKBKMW5`) loads on
    every page view **without consent**, and `Angulartics2GoogleTagManager`
    (`app.component.ts`) pushes page views into its `dataLayer`;
    `AuthenticationService` sets the signed-in uid as `userId`. The public
    container fires only Universal Analytics tags (`__ua`, property
    `UA-138165781-1`). Google shut Universal Analytics down in July 2024: the
    hits are no longer processed, but the browser still loads GTM and
    `analytics.js`, which set `_ga` cookies and send the hits, IP included.
  - **Device storage**: the splash shader's name (`splash.ts`) and the
    Angular service worker's caches; no cookie of the shell's own.
  - Fonts and icons are self-hosted (no Google Fonts).
- Bacteria Wars inside the shell (`/bacteriaGame`) uses the game's own
  Firebase project for accounts, saves and online play, shows no ads or
  tips, measures nothing and starts no Sentry of its own; errors it throws
  inside the shell reach the shell's `ErrorHandler`, so the shell's Sentry
  project.

## Non-goals

- No change to the Sentry configuration (that was #3236).
- No change to the legal pages of the portfolio, the game or RollaPolla, and
  no extraction of their shared text or styles into `shared-legal`.
- No legal pages for the remotes' standalone sites
  (`fourier-analysis.wolsok.de`, `shader-examples.wolsok.de`): raised to the
  manager as a follow-up.
- No consent banner and no change to Google Tag Manager or Angulartics2
  (decision 4; raised as a follow-up).
- No account self-deletion in the shell; deletion is by email, as the policy
  says.

## Decisions

1. **Own `/privacy` and `/impressum` in angular-examples, on
   `@wolsok/shared-legal`**, not a section in the portfolio's policy. The
   site has its own domain and its own services (Firebase project, Sentry
   project, remotes), the portfolio's policy already declines the apps, and
   the three other sites each carry both pages. The pages use `SITE_OWNER`
   through `SiteOwnerComponent` and `EmailForwardingComponent`, as wolsok.de
   does.
2. **German, the binding version, with a short English version below**, as
   on wolsok.de (`apps/portfolio/src/app/privacy`, `…/impressum`). The
   shell's UI is English, so the English part is a real summary that names
   every service, not one sentence.
3. **Linked from a footer on every page.** The shell grid already has a
   footer row (`.app-version`, #3345: at the bottom edge on a short page,
   after the content on a long one). It becomes a `<footer>` with
   "Privacy policy" and "Legal notice" (router links) beside the version.
   No side-nav entries: the main navigation lists the experiments
   (`APP_ROUTES`), and both other Angular sites link their legal pages from
   a footer.
4. **Google Tag Manager and Angulartics2 stay; the policy describes them**
   (the manager's condition on approving this spec, request 2206). The
   policy says what the container does today: `index.html` loads Tag Manager
   from Google on every page view, without asking; it loads Google
   Analytics (Universal Analytics, `analytics.js`), which sets the `_ga` and
   `_gid` cookies and sends a page view for the first load and for every
   page change (Angulartics2), with the page's address and path, the
   referring page, browser and device details and the IP address (the
   container sets no IP anonymisation), and, for a signed-in visitor, the
   account's uid as `userId`. It also says that Google, by its own
   statement, stopped processing Universal Analytics data in July 2024,
   names Google Ireland as provider and the possible transfer to the USA
   (DPF), and how to object: blocking cookies or Google's browser add-on.
   Whether the shell should ask for consent or drop the container is raised
   to the manager as a follow-up; this PR changes neither.
5. **Sentry as #3236 left it**, in the game's wording (section 10) adapted to
   the shell: errors only, what a report holds, IP received but not stored,
   no performance, replay or usage data, processor in the USA, 90 days, DPF
   plus SCCs. The policy also says errors of the embedded game land there.
6. **Firebase sections**: sign-in with Google (what Google passes, why,
   Art. 6 (1) (b) GDPR, the profile photo from Google's server, session in
   the browser under § 25 (2) No. 2 TDDDG, Firebase Auth starting on every
   visit and its frame on Safari and mobile, the account kept until deletion
   by email, and that no shader is saved to it today), Firestore (default
   shaders read, edits stay in the tab), provider Google Ireland, possible
   transfer to the USA under the DPF.
7. **Bacteria Wars and the other experiments**: the game's own policy
   (`https://bacteria-wars.wolsok.de/privacy`) applies to what the game
   stores in its cloud; inside the shell it shows no ads or tips and
   measures nothing. The other remotes are loaded from their hosts at AWS;
   experiments that use camera or microphone (Fourier analysis) process the
   signal only in the browser.
8. **Routes outside `APP_ROUTES`**: a separate `LEGAL_ROUTES` list
   (`/privacy`, `/impressum`), lazy-loaded components, each with `linkText`
   and `description` for `SeoService`, registered before the `**` redirect.
   They stay out of the side navigation, and `src/sitemap.xml` lists them
   (as wolsok.de and the game do); `seo.service.spec.ts` checks the legal
   routes too.
9. **Date of the policy**: "Stand" is the merge date.

## Acceptance

1. `/privacy` and `/impressum` render on angularexamples.wolsok.de (dev
   build checked), each with its own title, description and canonical URL.
2. Every page of the shell shows the footer with both links; following them
   opens the pages (Playwright e2e on two pages, one short, one long).
3. The privacy policy names: the controller from `SITE_OWNER` and the email
   forwarding; hosting at AWS and the remotes' hosts; Sentry as configured
   since #3236; Firebase Auth (Google sign-in) and Firestore with what they
   process; the embedded game with a link to its policy; device storage;
   Google Tag Manager and Google Analytics (Universal Analytics) with
   their cookies, the uid as `userId` and how to object; the visitor's
   rights.
4. The legal notice names the provider from `SITE_OWNER` with the VAT ID, in
   German and English, and links to the privacy policy.
5. Both pages use `@wolsok/shared-legal` (`SiteOwnerComponent`,
   `EmailForwardingComponent`, `SITE_OWNER`).
6. `nx affected -t lint,lint-templates,test,typecheck-specs,build` green;
   the shell's budgets hold (the two pages are lazy chunks).

## Open questions

None.
