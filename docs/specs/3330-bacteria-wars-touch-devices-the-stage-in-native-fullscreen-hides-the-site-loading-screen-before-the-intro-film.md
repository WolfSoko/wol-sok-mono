# #3330 Bacteria Wars, touch devices: the stage in native fullscreen hides the site loading screen before the intro film

## Goal

On a touch device the stage asks for the browser's fullscreen as it opens
(`StageFullscreen.open()`, `requestNativeOnOpen`). Once granted, the stage
sits in the browser's top layer and nothing outside it is seen. The site
loading screen `#bacteria-game-splash` is a sibling of the app root in
`apps/bacteria-game-remote/src/index.html`, so it vanishes behind the stage
and the visitor sees the main menu before `ProfileGate` is ready: the jump
#3241 set out to prevent. #3329 fixed this for the logo page after the
intro only (`LogoPage.overStage`). This change keeps the loading screen on
the screen whenever the browser shows an element fullscreen, from the first
moment on.

## Non-goals

- The logo page after the film (done in #3329); it keeps working, now
  through the shared placement.
- Any change to when the loading screen goes (`ProfileGate`, `IntroFilm`,
  the app's 20 s fallback).
- iPhones (no Fullscreen API): the stage never enters the top layer there.

## Decisions

1. **One placement rule in `splash.ts`: `placeSplash(doc)`.** The loading
   screen belongs in the element the browser shows fullscreen, or in the
   page's `body` where none is. It moves only when it is not there yet, and
   is laid out after a move so a fade that follows still runs. Reason: the
   loading screen's place is a concern of `splash.ts`, which already owns
   it for the logo page; one function keeps both cases the same.
2. **The stage calls it on every `fullscreenchange`**
   (`BacteriaGameComponent.onFullscreenChange`, before anything else), and
   the logo page calls it as it shows (replacing `overStage`). Reason: the
   change event is the one moment the browser's top layer changes; the
   request in `open()` is granted asynchronously, so calling at request
   time would be too early.
3. **Back into the `body` when the browser's fullscreen ends.** Reason: on
   a desktop the stage then goes back into the page (Escape), and a loading
   screen left inside an embedded stage could be clipped by its layout. In
   the `body` it is exactly where `index.html` put it, so the flow without
   native fullscreen is unchanged.
4. **No new state.** The splash is found by id each time; a page without
   one (shell, legal pages) does nothing.

## Acceptance

- A1: When the browser shows the stage fullscreen while the loading screen
  shows, the loading screen is moved into the stage, so it stays visible
  until `ProfileGate` is ready; the main menu never shows before that
  (unit spec on `placeSplash` and on the component's fullscreen handler).
- A2: When the browser's fullscreen ends, the loading screen goes back into
  the page's `body` (unit spec).
- A3: The logo page after the intro still shows over a fullscreen stage
  (existing `splash.spec.ts` tests stay green).
- A4: The flow without native fullscreen is unchanged: the loading screen
  stays where `index.html` put it (unit spec: no move without a fullscreen
  element; existing component and e2e specs stay green).
- A5: Checked in a 390x844 touch context in Chromium against the built
  game: after the opening tap the stage is fullscreen and the loading
  screen is its child and visible. No real phone is at hand in a cloud
  session; that is noted in the PR.

## Open questions

None.
