# shared-page-tags

A page's head tags, set in one place: title, description, canonical link,
robots and Open Graph tags (`og:title`, `og:description`, `og:type`,
`og:url`).

- `PageTags.set({ title, description, socialDescription, url, type, noindex })`
  sets the tags of the fields given and returns a function that puts every
  tag it touched back as it was. A `noindex` page gets robots `noindex` and
  neither canonical link nor `og:url`, whatever its `url`; `noindex: false`
  writes `index, follow`. The canonical link is created once and reused.
- `usePageTags(tags)` (injection context) holds a component's tags while it
  lives: fixed ones, or a function re-applied whenever the signals it reads
  change. On destroy it puts back what was there before the page.

Only `DOCUMENT`, `Title` and `Meta`, so it runs in server rendering and
prerendering too. Used by portfolio, angular-examples, rollapolla-analog and
bacteria-game-remote's legal pages (#3417); the game's watch page follows. Skipped in `tools/federation/workspace-federation.js`, so
the shell bundles its own copy.

`npx nx test shared-page-tags` runs its specs (Jest).
