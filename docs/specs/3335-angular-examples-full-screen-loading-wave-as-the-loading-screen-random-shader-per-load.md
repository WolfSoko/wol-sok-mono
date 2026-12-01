# Spec: angular-examples full-screen loading wave as the loading screen, random shader per load

Issue: [#3335](https://github.com/WolfSoko/wol-sok-mono/issues/3335)

## Goal

While angular-examples starts, the whole screen shows the
`@wolsok/loading-wave` animation instead of the small CSS spinner that today
sits at the top edge. Each load picks one of the built-in shaders at random,
so over several loads every variant shows. Once the app has rendered, the
loading screen fades out and leaves nothing behind.

## Today

`index.html` puts `.app-loading` (an SVG spinner) inside `<app-root>`.
`.app-loading` takes `height: 100%` of an `<app-root>` without a height, so
the spinner's `margin: auto` centres it in a box of zero height: it sticks
to the top edge. Angular replaces the content of `<app-root>` when it
renders, which cuts the spinner off without any transition.

## Non-goals

- No change to `@wolsok/loading-wave` in this PR beyond step 1 (decision
  7). The completion signal for the fade-out is
  [#3316](https://github.com/WolfSoko/wol-sok-mono/issues/3316); this
  hand-off does not depend on it (see decision 4).
- No change to the wave behind the content while a lazy page loads
  (`navigationLoading`, `app.component.html`).
- No splash in the remotes on their own ports.
- The light theme (`body.theme-alternate`, set by Angular after start) is
  not known before Angular: the loading screen uses the default dark theme.

## Decisions

1. **A splash beside `<app-root>`, not inside it.** `index.html` gets
   `<div id="app-splash" role="progressbar" aria-label="Loading Angular
   Examples">` before `<app-root>`, `position: fixed; inset: 0`, above the
   app, on the theme's surface colour (`--mat-sys-surface`, dots in
   `--mat-sys-primary`, accent `--mat-sys-tertiary`). Its CSS comes with
   the global stylesheet, so the full-screen background is there from the
   first paint, before any script. Angular renders below it, so the
   splash can fade out over the rendered app instead of being cut off.
   The old spinner markup and `_app-loading-style.scss` go.
2. **The wave starts after `initFederation`.** `@wolsok/loading-wave/core`
   is a shared bundle reached through the import map, which exists only
   once `initFederation` has run. Bundling a copy of the core into
   `main.ts` would load it twice (the directive in `app.component` takes
   the shared one). So `main.ts` loads a new relative module `./splash`
   with `import()` once federation is set up, beside `./bootstrap`, and
   the splash shows its plain background until then.
3. **Random shader, lazily loaded, never the same twice in a row.** The
   choice is `rippleShader` (in the core, already loaded) or one of the
   five exports of `@wolsok/loading-wave/shaders`, uniformly among the
   variants other than the one shown on the last load (kept in
   `localStorage` through `@wolsok/utils-browser-storage`, key
   `angular-examples.splash-shader`). For a variant of the shaders entry
   the splash loads that entry with a dynamic `import()` of its bare name,
   and starts the wave once the shader is there; a failed import starts
   the wave with `rippleShader`. The splash module never imports the
   shaders entry statically, so the shaders stay out of the scripts loaded
   at start and `check-lazy-shaders.mjs` (#3278) passes unchanged: it
   follows the static imports and `main`'s relative `import()`s, and the
   shaders bundle is fetched only on the loads that picked one of them, in
   parallel with the app's bundles. A spec checks that the list of
   variants names every export of the shaders entry, so a new built-in
   shader joins the rotation or the spec fails. Since the app imports
   `@wolsok/loading-wave` statically and now lazily too,
   `@nx/enforce-module-boundaries` would call every static import of it a
   static import of a lazy-loaded library; its option
   `checkDynamicDependenciesExceptions` in `.oxlintrc.json` names the
   lib's three entries, since bundling, not the rule, keeps the shaders
   lazy here, and `check-lazy-shaders.mjs` proves it on every build.
4. **The hand-off fades the splash element, not the wave, and always
   uncovers the app.** `bootstrap.ts` exports `appStartSettled`, which
   settles once `bootstrapApplication` has started the app or its failure
   was reported. One frame later (so the first render has painted) the
   splash gets a class that fades its opacity to 0 in 400 ms and stops
   taking pointer events; on `transitionend` (or after a timeout a little
   longer than the transition, in case no transition runs) the wave is
   disposed and the element removed, the element even when disposing
   throws. This never waits for `onRendererChange(null)`, the trap #3316
   describes. Under `prefers-reduced-motion: reduce` there is no
   transition and the splash goes at once. Where the splash chunk failed
   or had not arrived when the app started, the screen element goes at
   once and no wave starts later. A failed start uncovers the page too
   (the failure is reported as before): an opaque full-screen splash with
   a running wave would hide the page and cost the GPU forever, where the
   old spinner sat inside `<app-root>` and was cheap. `<app-root>` is
   `inert` in `index.html` until then. The hand-off lives in
   `splash/loading-screen.ts`, which `main.ts` imports statically and
   which imports nothing at runtime.
5. **Reduced motion.** The core already shows no wave under
   `prefers-reduced-motion` (the resting dots only); the fade-out is
   skipped as said above.
6. **The logic is a small testable module.** `apps/angular-examples/src/splash/`
   holds the hand-off `runLoadingScreen` (above), a pure
   `pickSplashShader(random, last)` with the variant list and
   `startSplash(element, deps)` that starts the wave and returns
   `end(): Promise<void>`; each is covered by Jest specs with the wave
   starter, storage and shader loader injected.

7. **The lib's `'auto'` must leave CPU renderers to the 2D canvas
   (step 1, PR [#3336](https://github.com/WolfSoko/wol-sok-mono/pull/3336)).**
   Measured in headless Chromium, WebGL there runs on SwiftShader without
   `failIfMajorPerformanceCaveat`, so the full-screen shader drew on the
   CPU and delayed the app's first render from about 0.45 s to 1–7 s. The
   core now also refuses a software renderer by its name (the manager's
   decision: fix the lib first, then this splash). On a real GPU every
   variant shows; without one the splash draws the dot wave on the 2D
   canvas, at no measurable cost to the start.

## Acceptance

1. At start the animation covers the whole viewport (the splash element's
   box equals the viewport); no spinner sits at the top edge.
2. Several loads show different shaders: the pick never repeats the
   previous load's variant, and over the loads every one of the six
   variants can be chosen.
3. After the app has rendered, the splash is removed from the DOM and the
   app takes clicks; no canvas of the splash remains.
4. With `prefers-reduced-motion: reduce` the splash shows no moving wave and
   goes without a fade.
5. The shell's production build passes `check-lazy-shaders.mjs`: no shader
   source reaches a script loaded at start.
6. Lint, tests and the angular-examples e2e pass.

## Open questions

None.
