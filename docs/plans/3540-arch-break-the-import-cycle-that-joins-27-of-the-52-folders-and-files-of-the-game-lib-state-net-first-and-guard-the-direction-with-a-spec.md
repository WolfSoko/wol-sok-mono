# Plan #3540: break the import cycle of the game lib

Spec: `docs/specs/3540-…-guard-the-direction-with-a-spec.md`. One PR per step,
each "Part of #3540", the last one "Closes #3540". Paths are under
`libs/features/lazy/bacteria-game/src/`. Before each commit: the lib's Jest,
`lint`, `lint-templates`, `typecheck-specs`, `nx format:write`; before each PR
the production build of `bacteria-game-remote`. Files move with `git mv`.

## Step 1: `state` without `net`

1. **The port.** `lib/state/online-play.ts` with its types; `Lockstep`
   implements `MatchLockstep`; `PlayerService`, `MatchRecorder`,
   `OnlineSeatSync`, `OnlineMatchService` and `FakeOnlineMatch` take the types
   from there. Commit `refactor(feat-lazy-bacteria-game): declare the online
   play port in state`.
2. **The turn.** Spec first, in `lib/state/game-state.service.spec.ts` on a
   stub port: nothing connected, a change applied, a second connect applies it
   once. Then `GameStateService.playOnline`, `lib/net/online-play.service.ts`
   with a spec, the call in `BacteriaGameComponent`; the online specs move to
   `lib/net/`. Commit `refactor(feat-lazy-bacteria-game): let net implement
   the online play of state`.
3. **Docs.** The lib's `CLAUDE.md`, "Online matches". Check:
   `grep -rE "\.\./net/" lib/state` finds nothing. e2e suites in CI.

## Step 2: leaves

1. Move `skip-keys.ts` and `connection-route.ts` with their specs; add
   `play-kinds.ts`; rewrite the imports.
2. Move `controls-settings.component.*` to `menu/settings/`, rewrite its
   Sass and TypeScript paths.
3. Docs: `films/skip-keys.ts` and `controls/controls-settings.component.ts` in
   the lib's `CLAUDE.md`.

## Step 3: `analytics/` a leaf

1. Move `match-analytics.ts`, `user-properties.ts` and `setting-change.ts`
   with their specs.
2. Move the consent service and its banner to `stats-consent/`; `index.ts` and
   `legal.ts` export from there. The build's `check-light-legal-pages.mjs`
   must stay green.
3. Docs: the Analytics section of the lib's `CLAUDE.md`.

## Step 4: `guest` → `social` → `net`

1. `MatchmakerService` reads the uid from `GameAccount`; its spec first (a
   player who changes while waiting).
2. `social/profile-onboarding.ts` with a spec; `LabPass`, the profile editor,
   the main menu and `PlayFlow` take it.
3. Docs: the Lab Pass section of the lib's `CLAUDE.md`.

## Step 5: the guard

1. Take the import reader out of `menu-boundaries.spec.ts` into
   `testing/import-graph.ts`; its resolver specs move along.
2. `folder-cycles.spec.ts` with samples for each rule; `storage` out of
   `MENU_FREE_FOLDERS`, and a check that every folder named exists. Verify by
   hand that a returned import of each pair fails it.
3. Docs: the menu section of the lib's `CLAUDE.md` names the new guard.
