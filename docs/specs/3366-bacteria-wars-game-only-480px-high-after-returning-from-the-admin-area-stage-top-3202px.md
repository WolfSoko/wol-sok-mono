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
reproduced in Chromium on the dev server, `/admin` → "To the game" gives
`--stage-top: 800px` (the sign-in gate fills the viewport) and `3296px` with
a 3000px-tall admin page, while the right value is `0px`. The stage's height
`max(30rem, calc(100dvh - var(--stage-top)))` then falls to its floor, 30rem =
480px.

## Decisions

- **`stageTop` follows the layout instead of being sampled.** The top of the
  stage is a layout value that changes whenever something above it changes
  (an old route leaving, the shell's toolbar wrapping, a late font); a single
  measurement at an arbitrary moment is the bug. `StageFullscreen.open()`
  starts a `ResizeObserver` on `document.body` and re-measures on every
  change of its size; `release()` stops it. The old page's removal shrinks the
  body, so the observer fires once it is gone.
- **The observer replaces the component's `window:resize` listener.** A width
  change resizes the body; a height-only change resizes the stage (its height
  follows `100dvh`) and so the body, unless the stage sits at its 30rem floor,
  where nothing above it moved either. One mechanism instead of two.
- **No feedback loop:** the stage's height follows `stageTop`, which resizes
  the body once more, and the re-measurement yields the same top; the signal
  does not change, so nothing re-renders.
- **Without `ResizeObserver`** (jsdom in specs) `open()` measures once, as
  before.
- `leave()` keeps its measurement after the next render.

## Non-goals

- The shell (`angular-examples`) loads the game through its exposed routes;
  the fix lives in the lib, so it applies there too, but nothing else in the
  shell changes.
- No change to the stage's CSS or its 30rem floor.

## Acceptance

1. `/admin` → "To the game" on the game's own site: `--stage-top` is `0px`
   and the stage fills the viewport (e2e, Chromium).
2. A fresh load of `/` still gives `--stage-top: 0px` and a full-height stage.
3. `StageFullscreen` re-measures when the observed body resizes, stops
   observing on `release()`, and measures once where there is no
   `ResizeObserver` (unit specs).
4. Lint, template lint, unit tests and spec typecheck of the touched projects
   pass.

## Open questions

None.
