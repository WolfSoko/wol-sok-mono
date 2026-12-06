# Plan: game only 480px high after returning from the admin area (#3366)

Spec: `docs/specs/3366-bacteria-wars-game-only-480px-high-after-returning-from-the-admin-area-stage-top-3202px.md`.

1. **e2e first.** `apps/bacteria-game-remote/e2e/bacteria-game-remote.spec.ts`:
   open `/admin`, follow "Back to the game", poll the stage's height until it
   equals the viewport's. Fails on `main` (480px).
2. **Drop the measuring.** `libs/features/lazy/bacteria-game/src/lib/stage/stage-fullscreen.ts`:
   remove `stageTop`, `measureStageTop` and the re-measure in `leave()`;
   `bacteria-game.component.ts`: remove the `window:resize` listener;
   `bacteria-game.component.html`: remove the `--stage-top` binding; its
   spec in `stage-fullscreen.spec.ts` goes with it. Commit with spec and plan.
3. **Host contract.** `bacteria-game.component.scss`: document on `.stage`
   that the host sets `--stage-top`. `apps/angular-examples/src/app/app.component.scss`:
   `.content-section` sets `--stage-top` from `$main-toolbar-height`, and
   from `$main-toolbar-height__small` under 600px.
4. **Checks.** `npx nx format:write`, `npx nx affected -t lint,lint-templates,test,typecheck-specs`,
   the game on its own site (admin round trip, resize, fullscreen) and in the
   shell at two widths, by hand in Chromium.

History: a first version kept the measurement current with a
`ResizeObserver` and a `MutationObserver` on the stage's ancestors (commits
`9a056f9`, `beb00a6`); `/simplify` found the static CSS offset, which the
manager chose (request 2225).
