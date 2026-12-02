# Plan: Bacteria Wars PWA, check for a new version on start, never during a match or replay (#3340)

Spec: `docs/specs/3340-bacteria-wars-pwa-check-for-a-new-version-on-start-never-during-a-match-or-replay.md`.
One PR, branch `3340-pwa-update-on-start`, test first per task.

## 1. `PlayInProgress` in the game lib

- Files: `libs/features/lazy/bacteria-game/src/lib/play-in-progress.ts` (+ `.spec.ts`), `src/index.ts` (export).
- A root service: `active` (a signal, true while any hold is on) and `holdWhile(on: () => boolean)`, used in an
  injection context. It holds while `on()` is true and lets go when the caller is destroyed.
- Spec: holds and releases with the signal, several holders count separately, and destroying a holder releases it.
- Commit: `feat(feat-lazy-bacteria-game): PlayInProgress tells when a match or replay runs (#3340)`

## 2. The stage and the replay viewer hold it

- Files: `bacteria-game.component.ts` (constructor: `holdWhile(this.hud.running)`),
  `replays/replay-viewer.component.ts` (constructor: `holdWhile(() => true)`), with their specs.
- Specs: the stage holds while a match is on and paused, and not in the menu; the viewer holds while it is open.
- Commit: `feat(feat-lazy-bacteria-game): a running match or open replay holds PlayInProgress (#3340)`

## 3. Start check and held offers in `pwa-updates.ts`

- Files: `apps/bacteria-game-remote/src/app/pwa-updates.ts` (+ `pwa-updates.spec.ts`).
- The initializer returns a promise. When the page is under service worker control (token `SERVICE_WORKER_CONTROLS_PAGE`,
  default `navigator.serviceWorker?.controller != null`), it runs `checkForUpdate()` raced against
  `START_UPDATE_WAIT_MS` (10 s). A new release → `RELOAD_PAGE` (the reload gets the installed release, no `activateUpdate()`), and the start waits for it.
- `VERSION_READY` (offer) and `UNRECOVERABLE_STATE` (reload) go out only once `PlayInProgress.active()` is false.
- Specs (fake `SwUpdate`, fake timers): reloads once on a new release found on start; no reload without one, offline
  (check rejects), or without control (no check at all); 10 s cap lets the start go on; the offer and the unrecoverable reload
  wait for a held `PlayInProgress` and come once it is released; the hourly check stays.
- Commit: `fix(bacteria-game-remote): load a new release on start, never interrupt a match or replay (#3340)`

## 4. Checks

- `npx nx format:write`, `npx nx affected -t lint,lint-templates,test,typecheck-specs`.
- `npx nx run bacteria-game-remote:build:production` (budgets, `check-lazy-admin`).
- Local release simulation (as in the spec): release A installed, B deployed, start 1 ends on B after one reload,
  start 2 does not reload. Results go into the PR description.
