# Plan #3330: keep the loading screen over the fullscreen stage

Spec: `docs/specs/3330-bacteria-wars-touch-devices-the-stage-in-native-fullscreen-hides-the-site-loading-screen-before-the-intro-film.md`

All files below are in `libs/features/lazy/bacteria-game/src/lib/`.

1. **`placeSplash` in `splash.ts`, test first.**
   - Tests in `splash.spec.ts`: moves into the fullscreen element; does
     nothing without a splash; stays (no move, no layout) where it already
     is; goes back to `body` once no element is fullscreen.
   - Implement `placeSplash(doc)`; `LogoPage.show` calls it instead of
     `overStage`, which goes.
   - Commit: `fix(feat-lazy-bacteria-game): one placement for the loading screen over a fullscreen stage`
2. **Stage follows the browser's fullscreen with the splash, test first.**
   - Test in `bacteria-game.component.spec.ts` ("while the player profile
     loads"): with the gate closed, the browser puts the stage on the
     screen; the loading screen is inside the stage and not `done`; when
     the browser lets go, it is back in `body`.
   - `onFullscreenChange` calls `placeSplash(this.document)` first.
   - Update the comment in `apps/bacteria-game-remote/src/index.html`
     naming where the loading screen may move.
   - Commit: `fix(feat-lazy-bacteria-game): keep the loading screen over the fullscreen stage before the intro`
3. **Checks and live check.** `nx test`, `lint`, `lint-templates`,
   `typecheck-specs` of `feat-lazy-bacteria-game`; format; a 390x844 touch
   Playwright check against the e2e build (temporary script in the
   scratchpad, not committed), result into the PR description.
4. **PR** to `main` with spec, plan, code, `Closes #3330`.
