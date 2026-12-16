# Spec #3417: one `shared-page-tags` lib for the page's head tags

Issue: #3417 (tracked in #2370).

## Goal

Title, description, canonical link, robots and Open Graph tags are set in one
place, `@wolsok/shared-page-tags` (`libs/shared/page-tags`, tag `shared`,
Angular only), instead of five hand-written copies:

- `apps/portfolio/src/app/seo.service.ts`
- `apps/angular-examples/src/app/core/seo.service.ts`
- `apps/rollapolla-analog/src/app/pages/site-tags.ts`
- `apps/bacteria-game-remote/src/app/legal/legal-page.ts`
- `libs/features/lazy/bacteria-game/src/lib/replays/watch-page.component.ts`

One rule set, one spec, and `rel = 'canonical'` written in one file.

## Non-goals

- The server-rendered public replay pages of `bacteria-wars-functions`
  (`site/render.ts`, `site/layout.ts`): they write HTML strings, no Angular.
- What each app decides: route data, languages, site texts, sitemaps.
- `twitter:*` tags: angular-examples drops its `twitter:title` and
  `twitter:description` (step 2's cleanup review), since X falls back to
  `og:title` and `og:description`; `twitter:card` and `twitter:image` stay
  static in its `index.html`.
- Other Open Graph tags (`og:image`, `og:site_name`, `og:locale`) stay in
  `index.html`.

## Design

### `PageTags` (service, `providedIn: 'root'`)

```ts
export interface PageTagValues {
  /** `<title>` and `og:title`. */
  readonly title?: string;
  /** `name="description"`, and `og:description` unless `socialDescription`. */
  readonly description?: string;
  /** `og:description` where link previews get another text. */
  readonly socialDescription?: string;
  /** Canonical link and `og:url`; ignored on a `noindex` page. */
  readonly url?: string;
  /** `og:type`. */
  readonly type?: string;
  /** true: robots `noindex`, no canonical, no `og:url`. false: robots `index, follow`. */
  readonly noindex?: boolean;
}

export class PageTags {
  /** Sets the given tags and returns a function that puts every touched tag back as it was. */
  public set(tags: PageTagValues): () => void;
}
```

Rules, in one place:

- A field left out leaves its tags untouched.
- `noindex: true` sets robots `noindex` and removes the canonical link and
  `og:url`, whatever `url` says (Google reads `noindex` beside a canonical as
  mixed signals; portfolio already does this).
- `noindex: false` sets robots `index, follow` (the tag both `index.html`s
  that carry one hold).
- `url` on an indexable page sets `og:url` and the canonical link, created
  once in `<head>` where missing, reused where present (no second link).
- The restore function records each touched tag's previous content, or its
  absence, and restores exactly that: a tag that was missing is removed
  again, a canonical link that was missing is removed, one that was there
  gets its old `href` back (or is put back after a `noindex` removed it).
- SSR-safe: only `DOCUMENT`, `Title` and `Meta`; no `window`.

### `usePageTags(tags)` (injection context)

For a component that holds its tags while it lives: takes `PageTagValues` or
a function returning them, applies them in an `effect` when a function is
given (re-applied on each change of the signals it reads), and on destroy
calls the restore function of the **first** application, so leaving puts
back what was there before the page.

### Apps

- **portfolio**: `SeoService` keeps route data, language and
  `removeAdScript`; it calls `PageTags.set` with
  `{ title, description, type: type ?? 'website', url, noindex: !!noindex }`.
  Indexable pages now carry robots `index, follow` rather than no robots tag
  (same meaning).
- **angular-examples**: `SeoService` keeps route data, site name, default
  description; title,
  description, `og:*` and canonical go through `PageTags.set`.
- **rollapolla-analog**: `site-tags.ts` keeps `SITE_TAGS`, `usePageTags`,
  `useNoindexPage`, `injectSetNotFoundStatus`; `injectApplyPageTags` maps its
  `robots` string to `noindex` and calls `PageTags.set`; the restore stays an
  explicit `SITE_TAGS` application (after a server-rendered page the DOM
  holds that page's tags, not the site's). Its `noindex` pages (not found,
  admin, my polls) lose their canonical link and `og:url`.
- **bacteria-game-remote**: `setUpLegalPage` keeps splash and fragment
  scrolling, its tags go through `usePageTags`.
- **feat-lazy-bacteria-game** watch page: its head goes through
  `usePageTags(() => ({ title, description, noindex: true }))`; it **loses
  its canonical on `/replays/{id}`** (decision below); CLAUDE.md's line about
  it changes accordingly.

### Federation

The shell (`angular-examples`) is the only federated app importing the lib,
and no exposed module does: skipped in `tools/federation/workspace-federation.js`
like `@wolsok/shared-error-reports`, so the shell bundles it.

## Decisions

1. **A `noindex` page has no canonical, in every app** (issue acceptance).
   This changes RollaPolla's not-found, admin and my-polls pages and the
   game's watch page, which point a canonical while `noindex`. Google
   documents that `noindex` plus `rel=canonical` sends conflicting signals;
   the watch page stays out of the index through `noindex` and
   `robots.txt`, and the gallery pages link `/replays/{id}` anyway.
2. **`noindex: false` writes `index, follow`, not removal**: angular-examples'
   and RollaPolla's `index.html` carry that tag, and the restore of a
   RollaPolla page sets it again today.
3. **`og:title`/`og:description` always go with title/description**: the game
   pages gain them; the restore removes them again on leaving, so the game's
   own head is unchanged after a legal page.
4. **Delivery**: one PR per app, see resolved question 1.

## Acceptance

1. `rel = 'canonical'` (or `.rel = 'canonical'`) is created in one file of
   the workspace's Angular sources: the lib's.
2. The five places set their tags through `@wolsok/shared-page-tags`.
3. A `noindex` page has no canonical and no `og:url` in every app (lib spec,
   plus the apps' noindex specs).
4. `npx nx graph` shows the lib used by `portfolio`, `angular-examples`,
   `rollapolla-analog`, `bacteria-game-remote` and `feat-lazy-bacteria-game`,
   with no new cycle.
5. Server-rendered HTML keeps title, description, canonical and robots right,
   checked for each app in its step after the build: portfolio's prerendered
   pages (`/`, `/career`, the not-found page), RollaPolla's SSR of `/` and
   `/polls`, and for the client-rendered apps the rendered head.
6. Affected `lint`, `lint-templates`, `test`, `typecheck-specs`, `build` green.

## Resolved questions

1. **One PR per app** (manager, request 2796), as the issue asks, since each
   change releases that app. Step 1 is the lib with the portfolio migration
   (the lib needs a first consumer); then one PR each for angular-examples,
   rollapolla-analog, bacteria-game-remote and feat-lazy-bacteria-game, each
   "Part of #3417"; the last one closes the issue, once acceptance 1 and 4
   hold.
2. **The watch page drops its canonical** (decision 1).
