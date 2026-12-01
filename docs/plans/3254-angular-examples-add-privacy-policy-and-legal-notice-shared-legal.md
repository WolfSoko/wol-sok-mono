# Plan: angular-examples privacy policy and legal notice ([#3254](https://github.com/WolfSoko/wol-sok-mono/issues/3254))

Spec: [`docs/specs/3254-angular-examples-add-privacy-policy-and-legal-notice-shared-legal.md`](../specs/3254-angular-examples-add-privacy-policy-and-legal-notice-shared-legal.md).

Before each commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`
and the touched projects' `test`.

## 1. Drop Google Tag Manager and Angulartics2 (spec decision 4)

- Files: `apps/angular-examples/src/index.html` (GTM snippet and
  `<noscript>` iframe), `apps/angular-examples/src/app/app.component.ts`,
  `apps/angular-examples/src/app/core/core.module.ts`,
  `libs/features/api/auth/src/lib/auth.module.ts`,
  `libs/features/api/auth/src/lib/authentication.service.ts`,
  `libs/features/api/auth/package.json`,
  `apps/shader-examples-remote/src/app/app.config.ts`, root `package.json`
  and `package-lock.json` (`npm uninstall angulartics2`).
- Tests: `app.component.spec.ts` and `core.module.spec.ts` lose their
  Angulartics2 setup; a new `index-html.spec.ts` in the shell fails when
  `index.html` names `googletagmanager.com` or `dataLayer`.
- Commit: `fix(angular-examples): drop the dead Universal Analytics tag manager`

## 2. Legal pages (spec decisions 1, 2, 5–9)

- Files: `apps/angular-examples/src/app/legal/` with `privacy.component.*`,
  `impressum.component.*`, `legal-page.scss`, `legal.routes.ts`
  (`LEGAL_ROUTES`, lazy components, `linkText` and `description`);
  `app-routing.ts` registers them before the `**` redirect;
  `src/sitemap.xml` gains both URLs.
- Tests first: `privacy.component.spec.ts` (controller from `SITE_OWNER`,
  email forwarding in both languages, sections for AWS, Sentry, Firebase
  sign-in, Firestore, the game's policy link; no analytics names),
  `impressum.component.spec.ts` (provider, VAT ID, both languages, link to
  `/privacy`), `seo.service.spec.ts` (legal routes have a description and
  are in the sitemap).
- Commit: `feat(angular-examples): add privacy policy and legal notice`

## 3. Footer links (spec decision 3)

- Files: `app.component.html` / `.scss` (the `footer` row becomes a
  `<footer>` with two router links and the version), `app.component.ts`
  (`RouterLink`).
- Tests first: `app.component.spec.ts` (footer links to `/privacy` and
  `/impressum`); Playwright `e2e/legal.spec.ts`: on `/performanceTests`
  (short) and `/home` (long) the footer links open the pages and their
  headings show.
- Commit: `feat(angular-examples): link the legal pages from the footer`

## 4. Docs

- `CLAUDE.md` (SEO & Sitemaps, angular-examples bullet): the legal pages,
  where they live, and that a new service of the shell goes into its policy
  in the same PR. `libs/shared/legal/README.md` and `site-owner.ts`'s doc
  comment name angular-examples among the sites.
- Commit: `docs(angular-examples): note the legal pages`
