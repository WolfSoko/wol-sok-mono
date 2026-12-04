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

- **`stageTop` follows the layout instead of being sampled.** The top of the
  stage is a layout value that changes whenever something above it changes
  (an old route leaving, the shell's toolbar wrapping, a late font); a single
  measurement at an arbitrary moment is the bug. `StageFullscreen.open()`
  watches every ancestor of the stage, from its parent up to the document's
  root, two ways, and re-measures on each report; `release()` stops both:
  - a `MutationObserver` (`childList`) for pages coming and going above the
    stage, whenever a leave animation lets the old page go;
  - a `ResizeObserver` for a new size (a new window size, a toolbar that
    wraps).

  Neither alone would do: on the game's own site the body is `height: 100vh`
  and the app's root `wolsok-root` is inline, so nothing resizes as the old
  page goes (checked in Chromium: a `ResizeObserver` alone only corrected the
  top through its first notification, and missed a page leaving later).

- **The observers replace the component's `window:resize` listener.** A width
  change resizes the root; a height-only change resizes the stage (its height
  follows `100dvh`) and so its ancestors, unless the stage sits at its 30rem floor,
  where nothing above it moved either. One mechanism instead of two.
- **No feedback loop:** the stage's height follows `stageTop`, which resizes
  its ancestors once more, and the re-measurement yields the same top; the signal
  does not change, so nothing re-renders.
- **Without the observers** `open()` measures once, as before.
- `leave()` keeps its measurement after the next render.

## Non-goals

- The shell (`angular-examples`) loads the game through its exposed routes;
  the fix lives in the lib, so it applies there too, but nothing else in the
  shell changes.
- No change to the stage's CSS or its 30rem floor.

## Acceptance

1. `/admin` → "Back to the game" on the game's own site: `--stage-top` is `0px`
   and the stage fills the viewport (e2e, Chromium).
2. A fresh load of `/` still gives `--stage-top: 0px` and a full-height stage.
3. `StageFullscreen` watches every ancestor of the stage, re-measures when one resizes or a page above it goes, stops
   observing on `release()`, and measures once where there is no
   `ResizeObserver` (unit specs).
4. Lint, template lint, unit tests and spec typecheck of the touched projects
   pass.

## Open questions

None.
