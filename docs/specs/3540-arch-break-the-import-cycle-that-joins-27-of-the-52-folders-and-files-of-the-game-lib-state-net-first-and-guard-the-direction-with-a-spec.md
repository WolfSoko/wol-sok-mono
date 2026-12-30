# #3540 Break the import cycle of the game lib and guard the direction

Issue: [#3540](https://github.com/WolfSoko/wol-sok-mono/issues/3540)

## Goal

27 of the 52 top-level units (folders and single files) of
`libs/features/lazy/bacteria-game/src/lib/` import each other in one cycle.
After this issue no pair of the issue's table imports each other, the largest
cycle left has 6 units, and a spec fails when a cycle comes back.

## Non-goals

- No change in behaviour, texts, styles or what the statistics report.
- `net/` does not become a lib yet, and the two cycles left (below) stay:
  both are follow-ups the issue names.
- No change to a public entry of the lib: `index.ts`, `legal.ts` and `start.ts`
  export the same names, from new paths where a file moved.

## Steps (one PR each, all "Part of #3540")

| Step | What                                                 | Largest cycles after it |
| ---- | ---------------------------------------------------- | ----------------------- |
| 1    | `state/` no longer imports `net/`                    | 27                      |
| 2    | Leaf types and helpers move down                     | 8, 4, 3                 |
| 3    | `analytics/` becomes a leaf                          | 6, 4, 3                 |
| 4    | `net` / `social` / `guest` get one direction         | 6, 4                    |
| 5    | The guard, `menu-boundaries.spec.ts` stale entry out | 6, 4                    |

Merged and deployed: step 1 in
[#3549](https://github.com/WolfSoko/wol-sok-mono/pull/3549) with 74.235.6, step 2 in
[#3550](https://github.com/WolfSoko/wol-sok-mono/pull/3550) with 74.235.7.

The figures come from a dry run that applies the moves below to the import
graph before step 1. Step 1 alone does not shrink the cycle, since `analytics` still joins
`state` and `net`; it removes the pair that is hardest to undo.

The two cycles left: `evolution.service.ts`, `films`, `settings`,
`settings.service.ts`, `sound`, `state`; and `flow`, `menu`, `replays`,
`winner-info`.

## Decisions

### Step 1: `state` declares the port, `net` implements it

1. **`state/online-play.ts` holds the port and its types**, and imports
   nothing of `net/`: `OnlinePlay` (`changes$`, `connected`, `setupChanged`,
   `matchStart`, `leave`, `countWin`), `SeatChange`, `OnlineMatchStart`,
   `OnlineMatchRef` and `MatchLockstep`, the part of `Lockstep` that
   `PlayerService` uses. `Lockstep` declares `implements MatchLockstep`.
2. **The stage connects the two, through a call**:
   `GameStateService.playOnline(play: OnlinePlay)`. A provider does not work:
   `GameStateService` sits in the root injector and does not see what the
   game's route or the stage provides (the same reason `GameCloud` is set by
   the route's initializer). Until it is called, the game has no online play:
   `setupChanged` and `matchStart` answer null, and there is nothing to leave.
   That is what an idle lobby answers today.
3. **`net/online-play.service.ts` is the adapter** (`OnlinePlayService`), a
   root service over `OnlineSeatSync` and `RoomTally`, which keep their jobs
   and their specs.
4. **`BacteriaGameComponent` calls it first in its constructor**, before
   `reset()` and before `OnlineFlow.start()`. The order matters: on a `start`
   event `OnlineFlow` starts the match, which must find the seat that
   `OnlineSeatSync` took from the events before it. A second stage on the same
   page connects the same service again, which replaces the subscription, so a
   change is never applied twice.
5. **The specs follow.** "No file of `state/`" includes specs: the online
   parts of `game-state.service.spec.ts`, `online-colors.spec.ts` and
   `player.service.spec.ts` that need `net/` move to `net/`, unchanged but for
   their imports and the connecting call. The port's own behaviour (nothing
   connected, connected twice) gets specs in `state/` on a stub.

### Step 2: leaves

6. `films/skip-keys.ts` and `net/connection-route.ts` move, with their specs,
   to the top of `lib/`: both import nothing, and each is used by several
   units.
7. The type `PlayKind` gets a file of its own, `lib/play-kinds.ts`. The
   catalog of the modes stays in `flow/play-modes.ts`.
8. `controls/controls-settings.component.*` moves to `menu/settings/`: it is a
   section of the settings screen, which alone shows it. `controls/` keeps
   the bindings and imports no settings.

### Step 3: `analytics/` is the event catalog

9. `match-analytics.ts` moves to `state/` (its only callers are there),
   `user-properties.ts` to `stage/` (called once, by the stage),
   `setting-change.ts` to `settings/`, and `stats-consent.service.ts` with
   `stats-banner.component.*` to a folder of their own, `stats-consent/`, since
   it waits for `support/`'s ads. `game-analytics.ts` and `screen-views.ts`
   stay.

### Step 4: `guest` → `social` → `net`

10. `MatchmakerService` needs one thing of `SocialService`: the uid of who
    plays. It takes it from `GameAccount.players`, which `SocialService.uid`
    and `OnlineMatchService` read as well.
11. The onboarding state the profile editor shows (`onboardingDue`,
    `welcoming`, `editorFocus` and their methods) becomes
    `social/profile-onboarding.ts`. `LabPass` decides when it is due and tells
    it; the editor and the menu read it there.

### Step 5: the guard

12. **`folder-cycles.spec.ts` beside `menu-boundaries.spec.ts`**, which keeps
    its own subject. Both read the lib through one helper in `src/testing/`,
    taken out of `menu-boundaries.spec.ts`, so there is one resolver.
13. It reads production files, type-only imports included, and fails when a
    unit joins a cycle that its list of known cycles does not name, when a
    listed cycle got smaller (so the list shrinks with it), when a pair of the
    table imports each other, when a file of `state/` (specs too) imports
    `net/`, and when it names a unit that does not exist. The same existence
    check covers `MENU_FREE_FOLDERS`, whose `storage` entry goes.

## Acceptance

- [ ] No file of `state/` imports `net/`, type-only imports included (step 1).
- [ ] None of the pairs in the issue's table import each other (steps 1 to 4).
- [ ] No cycle between top-level units has more than 7 units (step 3).
- [ ] A spec fails when one of these cycles comes back, and names no folder
      that does not exist (step 5).
- [ ] No change in behaviour; lint, `typecheck-specs`, the lib's tests, the
      game's production build and its e2e suites are green (every step).
- [ ] The lib's `CLAUDE.md` and `README.md` name the new paths (every step).

## Open questions

None.
