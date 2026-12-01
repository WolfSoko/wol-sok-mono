# Plan: angular-examples privacy policy and legal notice ([#3254](https://github.com/WolfSoko/wol-sok-mono/issues/3254))

Spec: [`docs/specs/3254-angular-examples-add-privacy-policy-and-legal-notice-shared-legal.md`](../specs/3254-angular-examples-add-privacy-policy-and-legal-notice-shared-legal.md).

Before each commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`
and the touched projects' `test`.

## 1. Legal pages (spec decisions 1, 2, 4–9)

- Files: `apps/angular-examples/src/app/legal/` with `privacy.component.*`,
  `impressum.component.*`, `legal-page.scss`, `legal.routes.ts`
  (`LEGAL_ROUTES`, lazy components, `linkText` and `description`);
  `app-routing.ts` registers them before the `**` redirect;
  `src/sitemap.xml` gains both URLs.
- Tests first: `privacy.component.spec.ts` (controller from `SITE_OWNER`,
  email forwarding in both languages, sections for AWS, Sentry, Firebase
  sign-in, Firestore, Google Tag Manager / Universal Analytics with the
  uid, the game's policy link),
  `impressum.component.spec.ts` (provider, VAT ID, both languages, link to
  `/privacy`), `seo.service.spec.ts` (legal routes have a description and
  are in the sitemap).
- Commit: `feat(angular-examples): add privacy policy and legal notice`

## 2. Footer links (spec decision 3)

- Files: `app.component.html` / `.scss` (the `footer` row becomes a
  `<footer>` with two router links and the version), `app.component.ts`
  (`RouterLink`).
- Tests first: `app.component.spec.ts` (footer links to `/privacy` and
  `/impressum`); Playwright `e2e/legal.spec.ts`: on `/performanceTests`
  (short) and `/home` (long) the footer links open the pages and their
  headings show.
- Commit: `feat(angular-examples): link the legal pages from the footer`

## 3. Docs

- `CLAUDE.md` (SEO & Sitemaps, angular-examples bullet): the legal pages,
  where they live, and that a new service of the shell goes into its policy
  in the same PR. `libs/shared/legal/` stays untouched: its README and
  `site-owner.ts` are deploy inputs of the portfolio, the game and RollaPolla,
  so naming the new site there would redeploy all three for a comment.
- Commit: `docs(angular-examples): note the legal pages`
