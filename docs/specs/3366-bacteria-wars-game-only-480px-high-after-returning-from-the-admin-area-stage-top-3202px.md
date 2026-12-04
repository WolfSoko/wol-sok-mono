# Bacteria Wars: game only 480px high after returning from the admin area (#3366)

## Goal

After an in-app navigation from another page of the game's site (the admin
area, the privacy policy, the legal notice) back to the game, the embedded
stage fills the viewport below what is above it, as it does on a fresh load.

## Cause

`StageFullscreen.measureStageTop()` measures where the stage starts
(`getBoundingClientRect().top + scrollY`) once, from the game component's
`ngAfterViewInit`, and again only on `window:resize` and after leaving the
stage's fullscreen. On a router navigation the new route's component runs
`ngAfterViewInit` inside the change detection pass that renders it, while the
page it replaces is still in the DOM above it: with `provideAnimations()` the
animation renderer removes the old route's elements only when the renderer
flushes, at the end of that pass. So the stage is measured below the old page:
reproduced in Chromium on the dev server, `/admin` → "Back to the game" gives
`--stage-top: 800px` (the sign-in gate fills the viewport) and `3296px` with
a 3000px-tall admin page, while the right value is `0px`. The stage's height
`max(30rem, calc(100dvh - var(--stage-top)))` then falls to its floor, 30rem =
480px.

## Decisions

- **No measured top: the host page declares what lies above the game, in
  CSS.** The measurement sampled a layout value at a moment the router does
  not guarantee; keeping it current with observers (a first draft of this PR:
  a `ResizeObserver` and a `MutationObserver` on every ancestor of the stage)
  works but keeps machinery for a value that is static in every host:
  - on the game's own site nothing is ever above the stage (`wolsok-root` is
    only `<router-outlet/>`, the stage the game component's first element),
    so the top is 0, the default of `var(--stage-top, 0px)`;
  - in the shell (`angular-examples`) only the toolbar is, in a grid row of
    fixed height (`$main-toolbar-height`, 64px; `$main-toolbar-height__small`,
    104px under 600px width). `.content-section` sets `--stage-top` from the
    same variables, so it cannot drift from the row; the custom property
    inherits down to the stage.

  The bug cannot come back whatever the router or a leave animation does.
  Cost: a one-line CSS contract between the shell and the game lib,
  documented on `.stage` and on `.content-section`. Decided by the manager
  on the altitude finding of `/simplify` (request 2225).

- **The measuring goes:** `StageFullscreen.stageTop`, `measureStageTop`, the
  re-measure after leaving fullscreen, the template binding and the
  component's `window:resize` listener. A window resize needs nothing: the
  stage's height follows `100dvh`.

## Non-goals

- No change to the stage's 30rem floor.
- The shell's own layout (toolbar row, footer) stays as it is.

## Acceptance

1. `/admin` → "Back to the game" on the game's own site: the stage fills the
   viewport (e2e on every desktop project).
2. A fresh load of `/` on the game's site still gives a stage as high as the
   viewport, also after a window resize and after leaving the stage's
   fullscreen.
3. In the shell, `/bacteriaGame` gives a stage from the toolbar's bottom to
   the viewport's bottom, at a wide and a narrow (< 600px) window.
4. Lint, template lint, unit tests and spec typecheck of the touched projects
   pass.

## Open questions

None.
