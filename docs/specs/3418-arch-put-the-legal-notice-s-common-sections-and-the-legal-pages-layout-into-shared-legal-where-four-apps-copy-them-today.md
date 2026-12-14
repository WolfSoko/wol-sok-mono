# #3418 — Legal notice sections and legal page layout in `shared-legal`

## Goal

The legal notice's common sections (Anbieter, Kontakt, Umsatzsteuer-ID,
Verbraucherstreitbeilegung, Haftung, Urheberrecht and the English summary)
and the reading layout of the legal pages exist once, in
`@wolsok/shared-legal`, so a change of the law's wording is one edit.

This PR is **step 1** of the issue: the lib's two components and the
migration of `portfolio` and `angular-examples`, whose notices are nearly
identical today. Step 2 (`bacteria-game-remote` and `rollapolla-analog`,
whose wording and page chrome differ) follows in a PR of its own, `Part of
#3418` as well.

## Non-goals

- No change to the game's or RollaPolla's legal pages in this step.
- No change to the privacy policies' text, the sitemaps, `noindex` rules,
  routes or footer links.
- No new tokens in the apps' global themes.

## Decisions

1. **`LegalNoticeComponent` (`<wolsok-legal-notice>`)** renders both
   articles (`lang="de"` binding, `lang="en"` summary) with the owner from
   `SITE_OWNER`. Inputs for what differs:
   - `sites: readonly string[]` (required): named in the German intro
     ("für die Seite X" / "für die Seiten X, Y und Z") and the English
     summary ("X is run by" / "X, Y and Z are run by"). The list is joined
     by a pure function `joinSites(sites, lang)` (no Oxford comma, so the
     text stays as it is; `Intl.ListFormat` would add one in English).
   - `linkedThirdParties: string` (required): what the liability section's
     German sentence names after "Die Seite verlinkt auf" ("Seiten Dritter
     wie GitHub, npm und Google Play", "Seiten Dritter, etwa …"), so each
     app keeps its punctuation. A string input, not content projection: it
     sits in the middle of a sentence.
   - `privacyPath?: string`: router path of the privacy policy. When set,
     the German contact section and the English summary link it; when not,
     both drop that sentence.
     Reason: one component per fact, like `SiteOwnerComponent`; the inputs
     are exactly the three places the two notices differ.
2. **One wording.** The shared text is the current one of both apps. The
   only text change: portfolio's English summary gains the sentence "How
   the site handles your data is in the privacy policy." with its link,
   which the shell's already has (the German version links it in both).
3. **`LegalPageComponent` (`<wolsok-legal-page>`)**, the reading column for
   impressum _and_ privacy pages: a wrapper with `ViewEncapsulation.None`
   whose rules are all scoped to the `wolsok-legal-page` element (with its
   own class, so they outrank an app's global `main h2`), since
   projected content carries the page's own encapsulation attribute and an
   encapsulated wrapper could not style its `h1`/`h2`/`p`. It sets
   spacing and reads everything else from custom properties with
   neutral defaults (`--legal-page-color`, `--legal-page-text-color`,
   `--legal-page-link-color`, `--legal-page-padding`,
   `--legal-page-margin-inline`, `--legal-page-heading-font-family` (or
   `--legal-page-h1-font-family` and `--legal-page-h2-font-family` each),
   `--legal-page-h1-size|weight|line-height`,
   `--legal-page-h2-size|weight|line-height`). It also feeds
   `--site-owner-link-color` from the link token.
   Reason over a Sass partial: an import of a lib's `.scss` needs a
   relative path into the lib or `includePaths` per app (Vite and esbuild
   differ), which the module boundaries cannot check; a component goes
   through the path alias.
4. **The apps' `legal-page.scss` keep only tokens** on the page's `:host`
   (custom properties inherit into the wrapper). Visual result unchanged,
   except `article + article` spacing (3rem), which the shell had and
   portfolio now gets too.
5. Server rendering: both components are plain templates without browser
   APIs, so portfolio's prerender is unaffected.

## Acceptance

1. `libs/shared/legal` exports `LegalNoticeComponent` and
   `LegalPageComponent`; a spec renders the notice in both languages
   (sites, owner, VAT ID, sections, privacy link present/absent) and one
   checks `joinSites`.
2. `portfolio` and `angular-examples` render `/impressum` through
   `<wolsok-legal-notice>`, and the text is unchanged apart from the site
   names (and decision 2); their specs stay green.
3. Both apps' impressum and privacy pages use `<wolsok-legal-page>`, and
   their `legal-page.scss` set only custom properties.
   The privacy pages' text does not change at all.
4. Sitemaps, `noindex`, routes and footer links unchanged
   (`seo.service.spec.ts`, `app.component.spec.ts` green).
5. Builds of both apps pass their budgets; lint, lint-templates and
   tests of the affected projects are green.

## Open questions

- None blocking. Step 2 decides how far the game's and RollaPolla's own
  wording can move onto the shared sections.
