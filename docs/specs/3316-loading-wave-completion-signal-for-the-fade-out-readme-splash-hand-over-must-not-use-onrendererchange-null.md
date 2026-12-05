# Spec: a completion signal for the loading wave's fade-out

Issue: [#3316](https://github.com/WolfSoko/wol-sok-mono/issues/3316), follow-up of [#3314](https://github.com/WolfSoko/wol-sok-mono/issues/3314) / PR [#3315](https://github.com/WolfSoko/wol-sok-mono/pull/3315).

## Goal

A page that hands over from a splash screen to its app must know when the
wave's fade-out after `setLoading(false)` has finished, without reading
`onRendererChange(null)` as that signal. `null` also comes from a lost WebGL
context without a 2D fallback (`LoadingWave.fallBackToCanvas`) and from a
restart by `setOptions`, so the README's splash example removes the splash
before the app is ready in those cases.

## Non-goals

- No change to the Angular directive or the spinner: they show and hide the
  wave inside a rendered app and need no completion signal.
- No change to the `angular-examples` splash: it fades its own element and
  calls `dispose()`, it never read `null` as the end of the fade. Only its
  spec's fake handle gets the new member.
- No change to `onRendererChange` itself: `null` keeps meaning "nothing draws
  right now".

## Decisions

1. **A method `settled(): Promise<void>` on `LoadingWaveHandle`, not a
   promise from `setLoading(false)`.** `setLoading` stays `void` for both
   values, so no caller (the directive, existing pages) gets an unhandled
   promise, and the type of `setLoading(true)` does not change meaning with
   its argument. The signal is a state the wave reaches, so a method that can
   be asked at any time fits it: "resolves once the wave is not loading and
   nothing more moves".
2. **What "settled" means.** The wave is not loading, and
   - with `'hide'`: it has faded out and removed its canvas;
   - with `'keep'`: the wave has faded out and the dots rest;
   - or nothing draws at all (no canvas could be made, the WebGL context was
     lost without a 2D fallback, the wave was disposed).
     While loading, the promise waits; a `setLoading(true)` during a fade-out
     keeps it waiting until the next fade-out completes. When the wave is
     already settled, it resolves at once.
3. **A fade that cannot run counts as done.** Off screen no frame finishes a
   fade. `setLoading(false)` off screen already frees a `'hide'` canvas at
   once; the same now holds when the host leaves the screen during the
   fade-out (`'hide'` frees the canvas, `'keep'` settles), so `settled()`
   never waits for the host to come back into view.
4. **The README's splash example awaits `settled()`** after
   `setLoading(false)` and removes the splash then; the branch for "nothing
   was drawing" goes, since `settled()` covers it. The hooks paragraph says
   that `null` from `onRendererChange` also follows a lost context and a
   restart, and points to `settled()` for the end of the fade.
5. A new public member is a `feat` of `ws-loading-wave` (minor bump of the
   published package), with no change to `libs/public` build targets.

## Acceptance

1. `settled()` resolves only after the fade-out has completed: with `'hide'`
   once the canvas is removed, with `'keep'` once the dots rest; not before.
2. A lost WebGL context without a 2D fallback while loading does not resolve
   `settled()`; it resolves at once after `setLoading(false)`, since nothing
   draws.
3. `settled()` resolves at once when nothing draws (no renderer) and the wave
   is not loading, after `dispose()`, and when the host is off screen during
   the fade-out.
4. A `setLoading(true)` during the fade-out keeps `settled()` pending until
   the next fade-out completes.
5. The README's splash hand-over removes the splash after `settled()`, not on
   `onRendererChange(null)`; the handle table lists `settled()`.
6. `ws-loading-wave` and `angular-examples` tests, lint and spec typecheck
   pass.

## Open questions

None.
