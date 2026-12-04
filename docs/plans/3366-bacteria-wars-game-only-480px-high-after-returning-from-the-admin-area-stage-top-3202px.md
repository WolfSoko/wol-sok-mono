# Plan: game only 480px high after returning from the admin area (#3366)

Spec: `docs/specs/3366-bacteria-wars-game-only-480px-high-after-returning-from-the-admin-area-stage-top-3202px.md`.

1. **e2e first.** `apps/bacteria-game-remote/e2e/bacteria-game-remote.spec.ts`:
   open `/admin`, follow "Back to the game", expect the stage's `--stage-top` to
   be `0px` and its height the viewport's. Fails on `main` (800px).
2. **Unit specs.** `libs/features/lazy/bacteria-game/src/lib/stage/stage-fullscreen.spec.ts`:
   with a fake `ResizeObserver`, `open()` observes every ancestor of the
   stage and a resize re-measures; with jsdom's `MutationObserver`, a page
   removed above the stage re-measures (3202 → 0); `release()` stops both;
   without observers, `open()` measures once.
3. **Fix.** `stage/stage-fullscreen.ts`: `open()` starts both observers on
   the stage's ancestors (`followLayout`), `release()` disconnects them.
   `bacteria-game.component.ts`: drop the `window:resize` listener
   `onResize`.
4. **Review fix.** A `ResizeObserver` on the body alone corrected the top
   only through its first notification on the game's own site (body
   `100vh`, inline `wolsok-root`): watch the ancestors' children too.
5. **Checks.** `npx nx format:write`, `npx nx affected -t lint,lint-templates,test,typecheck-specs`,
   the e2e spec on Chromium. Commit
   `fix(feat-lazy-bacteria-game): keep the stage's top in step with the page layout (#3366)`
   with spec and plan.
