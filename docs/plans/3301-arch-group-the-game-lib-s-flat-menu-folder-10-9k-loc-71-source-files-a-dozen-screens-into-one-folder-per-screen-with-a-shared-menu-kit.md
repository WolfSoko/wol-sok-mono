# Plan: group the game lib's flat `menu/` folder into one folder per screen with a shared `menu/kit` ([#3301](https://github.com/WolfSoko/wol-sok-mono/issues/3301))

Spec: `docs/specs/3301-arch-group-the-game-lib-s-flat-menu-folder-10-9k-loc-71-source-files-a-dozen-screens-into-one-folder-per-screen-with-a-shared-menu-kit.md`.
Each step is one PR "Part of #3301" and gets its plan section when its
session starts: step 1 (`menu/kit/`, merged in
[#3302](https://github.com/WolfSoko/wol-sok-mono/pull/3302)), step 2
(helpers out of `menu/`, merged in
[#3312](https://github.com/WolfSoko/wol-sok-mono/pull/3312)), step 3
(one folder per screen group, merged in
[#3370](https://github.com/WolfSoko/wol-sok-mono/pull/3370)) and step 4
(the guard) below.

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

## Step 3: one folder per screen group

Spec: "Decisions (step 3)" and "Acceptance (step 3)". Branch
`3301-screen-folders` off `main`.

### 1. Baseline

- `npx nx build bacteria-game-remote` on `main`; copy
  `dist/apps/bacteria-game-remote` to `tmp/dist-base`.
- Count the tests of `feat-lazy-bacteria-game` on `main`. The tests of a
  pure move are the existing specs: every moved spec must still run from
  its new folder, and the count must not drop. No new spec: the guard of
  the direction is step 4.

### 2. Move

- One throwaway script (in `tmp/`, not committed) holds the table of spec
  Decision 12, `git mv`s every file, then resolves every relative specifier
  of the lib's `.ts` and `.scss` files and of `src/testing/` against the old
  tree (TS `import`/`export … from`, `import()`, `jest.mock`, SCSS `@use`,
  `templateUrl`/`styleUrl`) and writes it again from the file's new place
  (spec Decision 18).
- `kit/dna-counter.component.ts`: the inline `@use 'kit/screen'` becomes
  `@use 'screen'` (the script resolves inline styles too).
- `ls menu/` shows only the nine folders.

### 3. Docs and comments

- The lib's `README.md` links `menu/colony/my-colony.component.ts`,
  `menu/new-game/new-game.component.ts`,
  `menu/new-game/level-map.component.ts`.
- The lib's `CLAUDE.md`: `menu/main/bacterium-menu.component.*`,
  `menu/main/bacterium/bacterium-items.ts`.
- The root `CLAUDE.md`: `menu/new-game/mission-list.component.ts`.
- `busy/bacteria-spinner.component.ts`: `menu/kit/swarm.component.ts`.
- `.oxlintrc.json`: the watch entry's override bans `**/menu/**`, not
  `**/menu/*` (spec Decision 19; a review finding of PR
  [#3370](https://github.com/WolfSoko/wol-sok-mono/pull/3370)).
- `grep` for `menu/<file>` of every moved file over `apps/`, `libs/`,
  `tools/` and the `CLAUDE.md`/`README.md` files is empty (spec acceptance
  3; older specs and plans keep their history).

### 4. Check

- A resolving check (same script) that no specifier in `menu/<group>/`
  leads into another group (spec acceptance 2).
- `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
  feat-lazy-bacteria-game`; the test count equals `main`'s.
- `npx nx build bacteria-game-remote`; compare with `tmp/dist-base` as in
  step 1 (same multiset of `.js` sizes, same CSS, source-map source order
  with the moved paths mapped back).
- `npx nx format:write`, `npx nx affected -t lint,lint-templates`.
- Commit: `refactor(feat-lazy-bacteria-game): group the menu's screens into
  one folder per screen group` (spec, plan and the move together).

### 5. PR

- PR "Part of #3301" with the acceptance table and the build comparison.

## Step 4: the guard

Spec: "Decisions (step 4)" and "Acceptance (step 4)". Branch
`3301-menu-guard` off `main`.

### 1. Baseline

- `npx nx build bacteria-game-remote` on `main`; copy
  `dist/apps/bacteria-game-remote` to `tmp/dist-base`.
- Count the tests of `feat-lazy-bacteria-game` on `main`.

### 2. The guard, test first

- Write `menu-boundaries.spec.ts` (spec Decisions 20 to 22, 24): collect
  the lib's `src/**/*.{ts,scss}`, extract the specifiers, resolve them,
  check rules 1 to 6. Rule 5 fails on `main` (the stylesheets of
  `weapon-pad/` take `../menu/kit/screen`), which is the red test for the
  token move; rules 1 to 4 and 6 pass already.
- Breach each rule once by hand (a scratch import in a screen, the kit,
  `hud/`, `weapon-pad/`; an importer removed from the table), see the
  named failure, revert. Record the five results for the PR.

### 3. Move the tokens

- `git mv menu/kit/_screen.scss _screen.scss`; its opening comment names
  the screens, the stage and the in-match widgets.
- Rewrite every `@use` of it (spec Decision 23): 13 stylesheets outside
  `menu/`, the screen groups' stylesheets, `settings/settings-page.scss`,
  `kit/screen-header.component.scss`, and the inline styles of
  `kit/dna-counter.component.ts` and `kit/achievement-count.component.ts`.
  A throwaway script (in `tmp/`) resolves each `@use` of the tokens and
  writes the new relative URL.
- Comments: `bacteria-game.component.scss`, `winner-info/winner.component.scss`,
  `apps/bacteria-wars-functions/src/site/layout.ts`,
  `apps/bacteria-game-remote/src/delete-account.html`.
- The spec is green; `grep -rn "kit/_screen\|kit/screen'"` over `apps/`,
  `libs/`, `tools/` and the `CLAUDE.md` files is empty.

### 4. Docs

- The lib's `CLAUDE.md`: a section "The menu's folders (#3301)" (spec
  Decision 25).

### 5. Check

- `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
  feat-lazy-bacteria-game`; the test count is `main`'s plus the new spec's.
- `npx nx build bacteria-game-remote`; compare with `tmp/dist-base` as in
  step 1, as spec Decision 26 says: CSS and every inlined component
  CSS identical (map names masked), the same scripts and source files per
  chunk; sizes may differ only by module order and minified names.
- `npx oxfmt` on the touched files, `npx nx affected -t lint,lint-templates`.
- Commit: `refactor(feat-lazy-bacteria-game): guard the menu's folder
  boundaries and move the screen tokens to the lib's root` (spec, plan,
  guard and move together).

### 6. PR

- PR "Part of #3301" with the acceptance table, the five breaches and the
  build comparison. After its deploy the issue goes to `status:done`
  (guideline G9: the last step).
