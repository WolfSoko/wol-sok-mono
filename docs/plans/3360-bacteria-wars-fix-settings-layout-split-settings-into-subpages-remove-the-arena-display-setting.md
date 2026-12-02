# Plan: Bacteria Wars, fix the settings layout, split the settings into subpages, remove the arena display setting (#3360)

Spec: `docs/specs/3360-bacteria-wars-fix-settings-layout-split-settings-into-subpages-remove-the-arena-display-setting.md`.
One PR, branch `3360-settings-subpages`, test first per task. Game lib paths below are under
`libs/features/lazy/bacteria-game/src/lib/`. The arena picker stays on the Display page ([#3361](https://github.com/WolfSoko/wol-sok-mono/issues/3361), decided on request 2217).

## 1. `PlayFlow.settingsPage`: the open page of the settings

- Files: `menu/settings/settings-page.ts` (`SettingsPage` ids and the overview's tile list: id, icon, title and summary
  keys; Privacy only where asked), `flow/play-flow.ts` (+ `play-flow.spec.ts`).
- `settingsPage` signal, `openSettingsPage(page)`; `show()` clears it; `back()` from a page goes to the overview;
  `backLabel` names "Settings" on a page. Each step plays the navigation sound.
- Specs: opening the settings starts on the overview; back from a page goes to the overview, then to the menu (and to
  the pause menu while paused); reopening the settings starts on the overview; the back label on a page.
- Commit: `feat(feat-lazy-bacteria-game): settings pages in the play flow (#3360)`

## 2. One component per settings page

- Files: `menu/settings/display-settings.component.*`, `sound-settings.component.*`, `screen-settings.component.*`,
  `matches-settings.component.*`, `privacy-settings.component.*`, `language-settings.component.*` (their
  tests in `settings.component.spec.ts`, which renders each page), one stylesheet all pages share, `menu/settings/settings-page.scss` (the
  page's panel, option rows, notes, wrapping toggle groups).
- Each page takes only its own inputs and outputs (Display: `locked`, `arenaSize`, `arenaLocks`, `activeArena`; Sound: the switches' outputs and
  `vibrationSupported`; Screen: fullscreen in and out); the logic moves with its markup unchanged.
- Specs: the existing settings specs, each on its page. Jest strips component styles, so the wrapping is checked in
  the running app (task 4).
- Commit: `refactor(feat-lazy-bacteria-game): one component per settings page (#3360)`

## 3. The overview and the switch between pages

- Files: `menu/settings.component.{ts,html,scss,spec.ts}`, `bacteria-game.component.html`, the texts (tile summaries
  in `{en,de}/settings.ts`).
- `SettingsComponent` takes `page` and emits `openPage`; it shows the header and the tiles (Material buttons with an
  icon, title and summary, a grid that wraps) on the overview, one page component (max 44rem) otherwise.
- Specs: the overview shows a tile per page (Privacy only where the game measures) and no controls; a tile emits its
  page; a page shows its controls and the header's title is the page's; texts in English and German.
- Commit: `feat(feat-lazy-bacteria-game): settings open on an overview of their pages (#3360)`

## 4. Check and document

- Run `nx format:write`, `nx affected -t lint,lint-templates,test,typecheck-specs`, the remote's production build.
- In the running app (`bacteria-game-remote` on a port of its own), at 360px and 1920px: the overview, each page,
  back and Escape, the pause menu's way in, and that no toggle group leaves its panel (Playwright screenshots for
  the PR).
- Update the lib's `CLAUDE.md` where it names the settings screen.
- Commit: `docs(feat-lazy-bacteria-game): settings pages (#3360)` if anything changed.
