# Spec: angular-examples: the layout fills the screen height, the version number sits at the bottom ([#3345](https://github.com/WolfSoko/wol-sok-mono/issues/3345))

## Goal

The angular-examples shell is at least as tall as the visible screen on
every page, so the version number (`.app-version`, the shell grid's footer
row) sits at the bottom edge of the screen on short pages such as
`/performanceTests` and follows the content on long pages. It holds on
mobile browsers whose visible viewport changes while the address bar shows
and hides.

## Today

- `apps/angular-examples/src/app/app.component.scss`: `:host` (`app-root`)
  and `.page-grid` set `height: 100%`. The grid has the rows
  `$main-toolbar-height 1fr auto` (`header`, `main`, `footer`; the footer is
  `.app-version`), on screens up to 600 px wide `104px 1fr`, so the footer
  falls into an implicit row there.
- Neither `html` nor `body` has a height (`styles.scss`), so `height: 100%`
  on `app-root` resolves to `auto` and every percentage height below it does
  too (`.page-grid`, `app-side-nav`, `.mat-sidenav-container` in
  `side-nav.component.scss`). The grid is only as tall as its content: on a
  short page the `1fr` row has no free space to take, and the version number
  ends right below the content, mid-screen. Measured on the dev build:
  `/performanceTests` at 1280 × 720 ends the version at 358 px, at
  390 × 844 at 446 px.
- On a long page the content makes the grid taller than the screen and the
  document scrolls; `.page-content`'s `overflow-y: auto` and the sidenav
  content never get a height of their own, so they never scroll themselves.
- The loading screen of [#3335](https://github.com/WolfSoko/wol-sok-mono/issues/3335)
  (`#app-splash` in `index.html`, `styles/_app-splash.scss`) is
  `position: fixed; inset: 0`: it covers the viewport whatever the height of
  `html`, `body` or the shell.

## Non-goals

- No change to the loading screen (`#app-splash`, `src/splash/`,
  `_app-splash.scss`).
- No removal of the dead `.content-section router-outlet + *` rule: that is
  [#3268](https://github.com/WolfSoko/wol-sok-mono/issues/3268), which touches
  the same grid; this change leaves `.content-section` alone so the two do not
  conflict.
- No sticky or fixed footer: on a long page the version number is reached by
  scrolling to the end, as today.
- No change to the toolbar, the side navigation or any page's own layout.
- No change to the remotes' standalone apps.

## Decisions

1. **The shell grid gets a minimum height of the dynamic viewport:
   `min-height: 100dvh` on `.page-grid`, in place of the
   `height: 100%` chain on `:host` and `.page-grid`.**
   With a minimum height the grid's `1fr` row takes the free space of a short
   page, so the footer row lands at the bottom edge; a long page grows the
   grid past it and the document scrolls exactly as today.
   - `dvh` (dynamic viewport height) is the height of the viewport as it is
     visible now: with the mobile address bar shown it is the small viewport,
     with it hidden the large one. A short page is not scrollable, so the bar
     stays shown and the shell is exactly as tall as what the visitor sees:
     no hidden footer, no scroll. A long page is taller than the large
     viewport, so the minimum never binds and the bar hiding while scrolling
     changes nothing in the layout (no jump).
   - No `100vh` fallback before it: `.browserslistrc` resolves to Chrome
     and Edge 156+, Firefox 153+ (ESR) and Safari / iOS 26+ (`not dead` only
     filters), and every one of them has the dynamic units (since Chrome
     108, Safari 15.4, Firefox 101). An older browser drops the declaration
     and lays out as before this change. The approved draft still named the
     fallback; the review found it dead and it went.
2. **Why not `html, body { height: 100% }`** (the user's fallback idea):
   - It is a fixed height, not a minimum. Carried down the chain it makes the
     grid exactly as tall as the screen, so on a long page the content would
     no longer grow the document; the `1fr` row would be capped and the
     scrolling would move into `.page-content` / the sidenav content
     (Material's `.mat-drawer-content` has `overflow: auto`). Mobile
     browsers hide their address bar only when the document scrolls, so the
     bar would stay shown for good, and every page that listens to the
     window's scroll would change. Making it `min-height: 100%` instead
     breaks the chain again: a percentage of a parent that has only a
     minimum height resolves to `auto`.
   - `100%` of `html` resolves against the initial containing block, which
     mobile browsers size to the small or the large viewport, never the
     dynamic one: depending on the browser the footer would sit above the
     bottom edge with the bar hidden or below it, hidden behind the bar,
     with the bar shown.
   - `100dvh` on the grid needs no height on `html`, `body` or `app-root` at
     all, so nothing else in the app depends on it.
3. **Why not `100svh` or `100lvh`.** `lvh` (large viewport) puts the footer
   behind the shown address bar on a short page and makes that page
   scrollable. `svh` (small viewport) never resizes, but on a page a little
   taller than the small viewport the footer ends above the bottom edge once
   the bar has hidden. `dvh` covers both; it resizes only on pages whose
   content is between the two heights, and there the footer moves with the
   bottom edge instead of leaving a gap.
4. **The percentage heights below the grid stay.** `app-side-nav` and
   `.mat-sidenav-container` keep `height: 100%`: a stretched grid item counts
   as having a definite height, so they fill the `main` row on a short page
   (the side navigation's backdrop and drawer cover the whole content area),
   and on a long page the row is as tall as the content, so neither scrolls
   on its own.
5. **`:host` keeps `display: block`, drops `height: 100%`**: it never
   resolved, and the grid now holds the minimum itself.
6. **The small-screen rows name the footer row**: `104px 1fr auto` like the
   wide `64px 1fr auto`, so the footer no longer depends on an implicit row.
7. **Checked by a Playwright e2e spec** (`e2e/layout.spec.ts`) at a desktop
   (1280 × 720) and a mobile (390 × 844) viewport: a resize of the viewport
   stands in for the address bar showing and hiding, which Playwright cannot
   emulate; `dvh` follows the viewport height in a desktop browser. So does
   `vh` there: the resize checks that the footer follows the viewport, not
   that the unit is `dvh` rather than `vh`; the mobile difference rests on
   the unit's definition.

A prototype of decisions 1, 5 and 6 on the dev build put the version's
bottom at 720 / 844 px on `/performanceTests`, kept
`/home` unchanged (document scroll height 3238 / 6978 px, no inner
scroller) and followed a resize 780 → 844 → 780 px without a scroll.

## Acceptance

1. On `/performanceTests` at 1280 × 720 and at 390 × 844, and on
   `/gravityWorld` at 390 × 844, the bottom of the version number is the
   bottom edge of the viewport, and the document does not scroll.
   Both render well below the viewport at those sizes in Chromium and
   Firefox (`/someGpuCalculations` is short too in some cases, but closer to
   the limit), and the e2e spec first checks that a page still is short, so
   a page that grows fails as such rather than as a layout bug.
   `/webassemblyTests`, named in the approved draft, renders nothing on the
   dev build or live (raised to the manager as a follow-up), so it is no
   page to check the layout on.
2. On a long page (`/home`), at both sizes, the version number comes after
   the content (its top is at or below the bottom of the content area), the
   document scrolls to show it at the end, and neither `.page-content` nor
   the sidenav content scrolls on its own (one scrollbar, the document's).
3. On `/performanceTests` at mobile width, when the viewport height changes
   (390 × 780 → 390 × 844 → 390 × 780, the address bar hiding and showing),
   the version number follows the bottom edge and the document never
   scrolls.
4. The loading screen of #3335 still covers the viewport at the first paint
   and leaves the app usable: `e2e/splash.spec.ts` stays green.
5. Checked in the running app at both widths on `/performanceTests`, with
   screenshots in the PR.

## Open questions

None.
