# Plan: group the game lib's flat `menu/` folder into one folder per screen with a shared `menu/kit` ([#3301](https://github.com/WolfSoko/wol-sok-mono/issues/3301))

Spec: `docs/specs/3301-arch-group-the-game-lib-s-flat-menu-folder-10-9k-loc-71-source-files-a-dozen-screens-into-one-folder-per-screen-with-a-shared-menu-kit.md`.
Each step is one PR "Part of #3301" and gets its plan section when its
session starts: step 1 (`menu/kit/`, merged in
[#3302](https://github.com/WolfSoko/wol-sok-mono/pull/3302)) and step 2
(helpers out of `menu/`) below; steps 3 and 4 follow.

Paths below are relative to `libs/features/lazy/bacteria-game/src/lib/`.

## Step 1: `menu/kit/`

### 1. Baseline

- `npx nx build bacteria-game-remote` on `main`; keep a copy of
  `dist/apps/bacteria-game-remote` as the baseline.
- The existing specs are the tests of a pure move: the suite of
  `feat-lazy-bacteria-game` must stay green and the two moved specs must
  still run from their new place. No new spec in this step; the guard of the
  folder's direction is step 4.

### 2. Move the widgets

- `git mv` into `menu/kit/`: `screen-header.component.ts`,
  `screen-header.component.scss`, `screen-header.component.spec.ts`,
  `_screen.scss`, `dna-helix.component.ts`, `achievement-icon.component.ts`,
  `achievement-icon.component.spec.ts`, `achievement-count.component.ts`.
- Fix the moved files' own relative imports (`../i18n/…` → `../../i18n/…`
  and the like); `screen-header`'s `@use 'screen'` and `achievement-count`'s
  inline `@use 'screen'` stay.

### 3. Rewrite the users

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

### 4. Check

- `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
  feat-lazy-bacteria-game`.
- `npx nx build bacteria-game-remote`; compare `browser/` with the
  baseline: same multiset of `.js` sizes and the same CSS, differences only
  in hashes, minified names, debugIds and map paths (spec Decision 6).
- `npx nx format:write`, `npx nx affected -t lint,lint-templates`.
- Commit: `refactor(feat-lazy-bacteria-game): move the menu's shared widgets
  into menu/kit` (spec, plan and the move together).

### 5. PR

- Branch `3301-menu-kit` off `main`, PR "Part of #3301" with the acceptance
  table and the build comparison.

## Step 2: helpers out of `menu/`

Spec: "Decisions (step 2)" and "Acceptance (step 2)". Branch
`3301-helpers-out-of-menu` off `main`.

### 1. Baseline

- `npx nx build bacteria-game-remote` on `main`; copy
  `dist/apps/bacteria-game-remote` to `tmp/dist-base`.
- Tests of a pure move are the existing specs: `flow/play-kind.spec.ts`,
  `flow/play-flow.spec.ts`, `menu/new-game.component.spec.ts` and
  `menu/evolution.component.spec.ts` import the moved symbols and must stay
  green from the new paths. No new spec: `DailyCard` is a type, and the
  guard of the direction is step 4.

### 2. `play-modes.ts` to `flow/`

- `git mv menu/play-modes.ts flow/play-modes.ts`; its imports
  `../state/game.states` and `../i18n/game-texts` keep their depth.
- `flow/play-flow.ts`, `flow/play-kind.ts`, `flow/play-kind.spec.ts`:
  `../menu/play-modes` → `./play-modes`.
- `menu/new-game.component.ts`, `menu/new-game.component.spec.ts`:
  `./play-modes` → `../flow/play-modes`.
- `README.md` of the lib: the link to `menu/play-modes.ts` →
  `flow/play-modes.ts`.

### 3. `DailyCard` to `flow/daily-card.ts`

- New `flow/daily-card.ts` with the interface and its doc comment, cut from
  `menu/menu-cards.ts`.
- `menu/menu-cards.ts`: `import type { DailyCard } from
  '../flow/daily-card'` for `dailyNoteText`.
- `flow/play-flow.ts`: `../menu/menu-cards` → `./daily-card` (type import).
- `menu/new-game.component.ts`: `DailyCard` from `../flow/daily-card`,
  the rest of `./menu-cards` unchanged.

### 4. `evolution-look.ts` to `colony-colors/`

- `git mv menu/evolution-look.ts colony-colors/evolution-look.ts`; its
  `../i18n/game-texts` import keeps its depth.
- `weapon-pad/weapon-pad.component.ts`: `../menu/evolution-look` →
  `../colony-colors/evolution-look`.
- `menu/colony-preview.component.ts`, `menu/evolution-fx.ts`,
  `menu/evolution.component.ts`, `menu/evolution.component.spec.ts`,
  `menu/new-game.component.ts`: `./evolution-look` →
  `../colony-colors/evolution-look`.

### 5. Check

- `grep -rn "/menu/" flow state net storage weapon-pad --include=*.ts` is
  empty; `grep -rn "play-modes\|evolution-look\|DailyCard"` finds only the
  new paths (older specs and plans keep their history).
- `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
  feat-lazy-bacteria-game`.
- `npx nx build bacteria-game-remote`; compare with `tmp/dist-base` as in
  step 1.
- `npx nx format:write`, `npx nx affected -t lint,lint-templates`.
- Commit: `refactor(feat-lazy-bacteria-game): move play modes, the daily
  card and the evolution look out of menu/` (spec, plan and the move
  together).

### 6. PR

- PR "Part of #3301" with the acceptance table and the build comparison.
