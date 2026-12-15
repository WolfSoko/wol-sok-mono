# #3418 step 2: the legal pages of Bacteria Wars and RollaPolla

Step 1 (#3464, deployed) added `LegalNoticeComponent` and
`LegalPageComponent` to `@wolsok/shared-legal` and moved `portfolio` and
`angular-examples` onto them. This step covers `bacteria-game-remote` and
`rollapolla-analog`, "where their wording allows it", and is the last step of
the issue.

## Findings

The two notices differ from the shared one in substance, not only in wording:

- **Bacteria Wars** (`apps/bacteria-game-remote/src/app/impressum/`) covers a
  web game _and_ an Android app (package name), has a full English version
  (not a summary) with its own section anchors (`#de-kontakt`,
  `#en-provider`, …, which the privacy policy and the game link to), and a
  separate liability section for content players enter (names, avatars:
  Articles 6 and 8 of the Digital Services Act). Its contact sentence also
  points to account deletion.
- **RollaPolla** (`apps/rollapolla-analog/src/app/pages/impressum.page.html`)
  is English only, written in the "we" form, names its email as the Digital
  Services Act's single point of contact (Articles 11 and 12) and has a
  section on reporting unlawful polls and messages.

Moving either onto `LegalNoticeComponent` would need inputs for whole
sections, a second language mode and a second voice, or a change of their
legal text. Both are worse than two notices that say what their sites need.

The layouts are closer: both are a reading column (46rem, line height 1.6)
with `h1`–`h3`, lists and a muted date line, inside each app's own page
chrome (the game's dark brand page with header, navigation and footer;
RollaPolla's container and Material theme).

## Goal

The game's and RollaPolla's legal pages (`/impressum`, `/privacy` on both)
use the shared reading column, so the column exists once; their texts stay
as they are. Portfolio's multi-site notice reads correctly in the plural.

## Non-goals

- No change to the text of the game's or RollaPolla's legal pages.
- No move of their notices onto `LegalNoticeComponent` (see Findings and
  open question 1).
- The game's and RollaPolla's page chrome (header, brand, navigation,
  footer, page background, the owner card) stays in the apps.
- Portfolio's global `main h2` (follow-up request with the manager).

## Decisions

1. **The game and RollaPolla keep their own notice text.** Reason: the
   differences are legal content (sections, scope, language, voice), not
   wording; sharing them would change what the notices say. What they share
   with the other sites already comes from the lib: the provider
   (`SiteOwnerComponent`, `SITE_OWNER`).
2. **`LegalPageComponent` covers what the column needs on all four sites**,
   as rules with neutral defaults and as few new tokens as the two apps
   need:
   - `h3` (`--legal-page-h3-font`), `ul` indentation (`padding-inline-start:
     1.25rem`, as both apps have it), and a muted line for the date
     (`p.legal-page-note`, `--legal-page-muted-color`), which replaces the
     apps' `.stand` and `.updated` classes (class names only);
   - `--legal-page-max-width` (default `70ch`), `--legal-page-line-height`
     (default `1.65`), `--legal-page-h2-color` (default: the column's
     colour), `--legal-page-block-margin` for paragraphs and lists (default:
     the browser's `1em 0`), and `--legal-page-article-divider` with
     `--legal-page-article-gap` for the space and an optional rule between
     the German and the English article (default `3rem`, no rule).
     Portfolio and the shell keep their look: every default is what they
     render today.
3. **Each app's stylesheet for its legal pages sets the tokens and keeps
   only its page chrome**: the game's `_legal-page.scss` keeps the dark
   page, header, navigation, footer and the owner card; RollaPolla's
   `legal-page.scss` sets tokens only (its column was `.legal-page` inside
   `.rap-container`, which stays for the page width).
4. **Plural wording on multi-site notices.** On portfolio's notice (three
   sites) "Die Inhalte dieser Seite", "Die Seite verlinkt auf", "Texte und
   Grafiken dieser Seite … Ihr Quellcode" and "How the site handles your
   data" become "dieser Seiten", "Die Seiten verlinken auf", "dieser Seiten
   … Ihr Quellcode" and "How the sites handle your data", following
   `sites.length` like the intro already does. The shell's single-site
   notice is unchanged. This is the only text change of this step.
5. The game's legal pages stay light: `shared-legal` imports neither the
   game nor Firebase, so `check-light-legal-pages.mjs` keeps passing; the
   build checks it.

## Acceptance

1. `LegalPageComponent` styles `h3`, lists and `p.legal-page-note`, and has
   the tokens of decision 2 with defaults equal to today's look; its specs
   cover the scoping and the defaults that keep portfolio and the shell as
   they are.
2. The game's and RollaPolla's `/impressum` and `/privacy` render inside
   `<wolsok-legal-page>`; the text of all four pages (rendered from the
   production builds, RollaPolla's server-rendered HTML included) is
   unchanged.
3. Portfolio's `/impressum` reads in the plural in the four places of
   decision 4 and nowhere else changes; the shell's `/impressum` text is
   unchanged.
4. Screenshots of the game's and RollaPolla's legal pages, desktop and
   phone, before and after, show the same layout.
5. Titles, descriptions, canonical URLs, `noindex` rules, sitemaps and the
   pages' links and anchors are unchanged.
6. Builds pass their budgets and the game's `check-light-legal-pages.mjs`;
   test, lint, lint-templates and typecheck-specs are green for the touched
   projects.

## Open questions

1. Should the game's and RollaPolla's notice _text_ move onto the shared
   component after all, accepting changes to what they say? Recommended:
   no (decision 1); #3418 is then done with this step.
2. Decision 4 changes portfolio's legal text in four places. Recommended:
   yes, the singular is wrong for a notice covering three sites.

## Changes during the build

- **A fifth plural place.** The German contact sentence "Wie die Seite mit
  deinen Daten umgeht" is the German twin of "How the site handles your
  data" (decision 4) and was singular too; it follows the site count as
  well ("Wie die Seiten mit deinen Daten umgehen").
- **The legal pages moved into the entry `@wolsok/shared-legal/pages`.**
  The production builds showed the experiment remotes, which import only
  `LegalLinksComponent`, bundling the whole lib (tree-shaking keeps every
  component of an entry an app imports), and `shader-examples-remote` passed
  its script budget's warning. `LegalNoticeComponent` and
  `LegalPageComponent` now come from `@wolsok/shared-legal/pages`; the
  remotes are back under their warnings.
- **Spacing unified by the column**: RollaPolla's section headings get 2rem
  above them instead of 2.5rem and the game's `h3` 1.5rem instead of
  1.25rem. The lists' indent (`--legal-page-list-indent`, default the
  browser's 40px) and the owner's address's margin
  (`--legal-page-owner-margin`, default the block margin) got tokens of
  their own, so the shell's list and RollaPolla's gap under "Provider" stay
  as they were.
