# Plan: group the game lib's flat `menu/` folder into one folder per screen with a shared `menu/kit` ([#3301](https://github.com/WolfSoko/wol-sok-mono/issues/3301))

Spec: `docs/specs/3301-arch-group-the-game-lib-s-flat-menu-folder-10-9k-loc-71-source-files-a-dozen-screens-into-one-folder-per-screen-with-a-shared-menu-kit.md`.
This plan covers step 1 (`menu/kit/`), one PR "Part of #3301"; steps 2-4
get their own plan section when their session starts.

Paths below are relative to `libs/features/lazy/bacteria-game/src/lib/`.

## 1. Baseline

- `npx nx build bacteria-game-remote` on `main`; keep a copy of
  `dist/apps/bacteria-game-remote` as the baseline.
- The existing specs are the tests of a pure move: the suite of
  `feat-lazy-bacteria-game` must stay green and the two moved specs must
  still run from their new place. No new spec in this step; the guard of the
  folder's direction is step 4.

## 2. Move the widgets

- `git mv` into `menu/kit/`: `screen-header.component.ts`,
  `screen-header.component.scss`, `screen-header.component.spec.ts`,
  `_screen.scss`, `dna-helix.component.ts`, `achievement-icon.component.ts`,
  `achievement-icon.component.spec.ts`, `achievement-count.component.ts`.
- Fix the moved files' own relative imports (`../i18n/…` → `../../i18n/…`
  and the like); `screen-header`'s `@use 'screen'` and `achievement-count`'s
  inline `@use 'screen'` stay.

## 3. Rewrite the users

- TS inside `menu/`: `./screen-header.component`, `./dna-helix.component`,
  `./achievement-icon.component`, `./achievement-count.component` →
  `./kit/…` (`my-colony`, `evolution`, `friends-screen`, `settings`,
  `profile`, `help`, `achievements`, `new-game`, `dna-counter`,
  `profile-card`).
- TS outside: `../menu/screen-header.component` (`boards/leaderboards`,
  `replays/my-matches`, `replays/replay-screen`),
  `../menu/achievement-icon.component` and `../menu/dna-helix.component`
  (`winner-info/winner`) → `../menu/kit/…`.
- SCSS inside `menu/` (and `dna-counter`'s inline styles): `@use 'screen'`
  → `@use 'kit/screen'`.
- SCSS outside: `@use '../menu/screen'` → `'../menu/kit/screen'`,
  `@use 'menu/screen'` → `'menu/kit/screen'`.
- Comments naming `menu/_screen.scss`: `bacteria-game.component.scss`,
  `winner-info/winner.component.scss`,
  `apps/bacteria-wars-functions/src/site/layout.ts`.
- `grep` for every old path (spec acceptance 2) over `apps/`, `libs/`, `tools/`
  and the `CLAUDE.md` files comes back empty (older specs and plans keep
  their history).

## 4. Check

- `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
  feat-lazy-bacteria-game`.
- `npx nx build bacteria-game-remote`; compare `browser/` with the
  baseline: same file names and sizes, `cmp` of the scripts and styles.
- `npx nx format:write`, `npx nx affected -t lint,lint-templates`.
- Commit: `refactor(feat-lazy-bacteria-game): move the menu's shared widgets
  into menu/kit` (spec, plan and the move together).

## 5. PR

- Branch `3301-menu-kit` off `main`, PR "Part of #3301" with the acceptance
  table and the build comparison.
