# Spec: group the game lib's flat `menu/` folder into one folder per screen with a shared `menu/kit` ([#3301](https://github.com/WolfSoko/wol-sok-mono/issues/3301))

## Goal

`libs/features/lazy/bacteria-game/src/lib/menu/` holds 71 source files of
about a dozen screens side by side, plus the widgets they share. Give every
screen a folder of its own, put what several screens share into `menu/kit/`,
and move the non-UI helpers that other folders need out of `menu/`, so the
folder's boundaries are visible and checked. Structure only: no behaviour,
text, style or bundle change.

## Non-goals

- No change to what a screen does or shows, and no new lazy chunk per
  screen (that needs the boundaries first, it is not part of this issue).
- `storage/` stays where it is (#3218 moves it, still `status:idea` with no
  open PR, so the two do not rewrite the same imports at once).
- No public API change: nothing in `menu/` is exported from the lib's
  `index.ts` or an entry point.

## Steps (one PR each, all "Part of #3301")

The issue plans four steps, each its own PR (guideline G9). This session
delivers step 1; the issue goes back to `status:create-spec` once it is
deployed, and the next end-to-end session starts the next step from this
spec.

1. **`menu/kit/`**: move `screen-header.component.{ts,scss,spec.ts}`,
   `_screen.scss`, `dna-helix.component.ts`,
   `achievement-icon.component.{ts,spec.ts}` and
   `achievement-count.component.ts` into `menu/kit/`, and rewrite every
   import, `@use` and comment that names them.
2. **Helpers out of `menu/`**: `play-modes.ts` (with its spec, if any) and
   the `DailyCard` type of `menu-cards.ts` to `flow/`; `evolution-look.ts`
   to `colony-colors/`. `flow/` and `weapon-pad/` then import nothing from
   `menu/`.
3. **One folder per screen group**: `menu/main/`, `menu/new-game/`,
   `menu/colony/` (with `bacterium/` below it), `menu/online/`,
   `menu/profile/`, `menu/friends/`, `menu/achievements/`,
   `menu/settings/`, `menu/help/`.
4. **The guard**: a spec (or an oxlint `no-restricted-imports` override)
   that keeps the direction: screens import `menu/kit` and sibling domain
   folders, never another screen folder; folders outside `menu/` import only
   `menu/kit` and the screen components `bacteria-game.component.ts` mounts.

## Decisions

1. **The kit holds exactly the five widgets the issue names.** They are the
   ones that more than one screen or a folder outside `menu/` uses today:
   `ScreenHeaderComponent` (most screens, `boards/`, `replays/`),
   `_screen.scss` (every screen's stylesheet and the stylesheets of the
   stage, the HUD and the in-match widgets), `DnaHelixComponent`
   (`dna-counter`, `my-colony`, `evolution`, `winner-info`),
   `AchievementIconComponent` (`achievements`, `winner-info`) and
   `AchievementCountComponent` (`achievements`, `profile-card`). Reason:
   the issue's list; a widget only one screen uses moves with that screen in
   step 3. The rule, not a count, decides membership in later steps.
2. **`git mv`, not copy and delete**, so `git log --follow` keeps each
   file's history.
3. **`@use 'kit/screen'` keeps the namespace.** Sass names a module after
   the last segment of its URL, so `@use 'kit/screen'` (and
   `'../menu/kit/screen'`, `'menu/kit/screen'`) still exposes it as
   `screen.`; no rule body changes. Inline `styles` that `@use 'screen'`
   resolve against their component's file, as the stylesheets do:
   `achievement-count` moves next to `_screen.scss` and keeps its line,
   `dna-counter` stays and takes `kit/screen`.
4. **Specs move with their files** and keep their relative imports; the
   lib's `src/testing/` is untouched (it imports `menu/level-preview.service`,
   which step 3 moves).
5. **Comments and docs follow the move**: every comment that names
   `menu/_screen.scss` (the lib's `bacteria-game.component.scss`,
   `winner-info/winner.component.scss`, and the functions'
   `site/layout.ts`) names `menu/kit/_screen.scss`. The root `CLAUDE.md`
   names the icon component and its spec by file name only, so it stays.
6. **Proof of "no bundle change"**: the production build of
   `bacteria-game-remote` before and after the move gives the same file
   names (content hashes) and the same sizes, or, where the only difference
   is a path embedded in a source map, the same JavaScript and CSS. Reason:
   the issue asks for unchanged budgets; identical output is the strongest
   evidence that no import order changed.

## Acceptance (step 1)

1. `menu/kit/` holds the five widgets (with `screen-header`'s stylesheet and
   the two specs); none of them is left at `menu/`'s top level.
2. No source or config file under `apps/`, `libs/` or `tools/`, and no
   `CLAUDE.md`, imports, `@use`s or names the old paths
   (`menu/screen-header.component`, `menu/screen`, `menu/_screen.scss`,
   `menu/dna-helix.component`, `menu/achievement-icon.component`,
   `menu/achievement-count.component`, or `./`-relative forms of them from
   inside `menu/`).
3. `npx nx run-many -t lint,lint-templates,test,typecheck-specs -p
   feat-lazy-bacteria-game` is green.
4. `npx nx build bacteria-game-remote` is green within its budgets, and its
   scripts and styles are byte-identical to the build of `main` before the
   move (Decision 6).

## Acceptance (whole issue, from #3301)

- `menu/` has no source file at its top level except an optional
  `index.ts` (step 3).
- No file in `flow/`, `state/`, `net/`, `storage/` or `weapon-pad/`
  imports from `menu/` (step 2).
- No screen folder imports from another screen folder, checked by a spec or
  lint override (step 4).
- Lint, templates, tests, spec typecheck and the game's build green with
  unchanged budgets (every step).

## Open questions

- Step 4: spec or oxlint override. A spec next to the folder (as the
  engine's `perf-inputs.spec.ts` checks its inputs) needs no workspace
  config, while an `.oxlintrc.json` override is an input of every lint.
  Decided in step 4's spec update.
- Where the shared tokens live. Besides the screens, the stage, the HUD and
  the in-match widgets (`hud-bar`, `weapon-pad/`, `boost-pad/`,
  `winner-info/` and others) `@use` `_screen.scss`, so after step 1 those
  folders reach `menu/kit` for styling alone. Step 1 keeps the issue's
  destination; step 4's spec update decides whether the tokens move to a
  lib-level stylesheet (same `screen.` namespace, no CSS change) before
  the guard fixes what may import `menu/kit`.
