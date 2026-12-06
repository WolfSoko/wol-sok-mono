# Plan: a completion signal for the loading wave's fade-out

Spec: [docs/specs/3316-…](../specs/3316-loading-wave-completion-signal-for-the-fade-out-readme-splash-hand-over-must-not-use-onrendererchange-null.md),
issue [#3316](https://github.com/WolfSoko/wol-sok-mono/issues/3316).

## 1. `LoadingWave.settled()` in the core

- Files: `libs/public/ws-loading-wave/core/src/loading-wave.ts`,
  `loading-wave.spec.ts`.
- Tests first (red): `settled()` pending while loading and during the fade,
  resolved after `'hide'` removed the canvas and after `'keep'`'s dots rest;
  pending after a context loss without 2D fallback while loading, resolved at
  once after `setLoading(false)` then; resolved at once with no renderer,
  after `dispose()`, when the host leaves the screen mid-fade (`'hide'` frees
  the canvas); `setLoading(true)` mid-fade keeps it pending until the next
  fade-out.
- Code: one pending promise (created lazily, resolved and dropped once the
  wave settles); a private `settleIfIdle()` called where the wave comes to
  rest: after the last fade frame (`finished`, or `settled` while not
  loading), in `unmount()` while not loading, in `setLoading(false)` when no
  frame will run, in `dispose()`, and in `setVisible(false)` mid-fade (with
  `'hide'` through `unmount()`).
- Commit: `feat(ws-loading-wave): tell when the wave's fade-out has finished`.

## 2. The handle and the README

- Files: `core/src/start-loading-wave.ts` (+ spec),
  `libs/public/ws-loading-wave/README.md`,
  `apps/angular-examples/src/splash/splash.spec.ts` (fake handle gets
  `settled`).
- Tests first: `startLoadingWave(...).settled()` resolves after the fade-out
  through the handle.
- Code: `settled` on `LoadingWaveHandle`, delegating to the wave; README
  splash example awaits `settled()`, handle table lists it, hooks paragraph
  says what `null` covers.
- Commit: same `feat(ws-loading-wave)` commit or a `docs` follow-up in it.

## 3. Checks

- `npx nx test ws-loading-wave`, `npx nx test angular-examples` (splash
  specs), `npx nx run-many -t typecheck-specs -p ws-loading-wave,angular-examples`,
  `npx nx affected -t lint,lint-templates`, `npx nx format:write`,
  `npx nx build ws-loading-wave`.
