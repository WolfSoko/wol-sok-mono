# Bacteria Wars: fix the settings layout, split the settings into subpages, remove the arena display setting (#3360)

Issue: [#3360](https://github.com/WolfSoko/wol-sok-mono/issues/3360) (the user's words: "Fix layout bacteria-wars.
Setting aufspalten in Subpages. Darstellung für die Arena entfernen.", with a screenshot of the settings screen).

## Goal

The settings screen fits on every screen: no row of options runs out of its card. Instead of one long page of seven
cards, the settings open on an overview of their groups, and each group is a page of its own. The "Arena" picker
("Jedes Level seine eigene") is gone, and with it the arenas as an earned reward that only that picker used.

## What the screen does today

- `SettingsComponent` (`menu/settings.component.*`, 350 template lines) shows every group as a card in a grid
  (`screen.sections(22rem)`): Display, Sound, Controls, Screen, Matches, Privacy (only where the game measures) and
  Language.
- Material's `mat-button-toggle-group` is an `inline-flex` row that never wraps. The four "Who is winning at the
  fronts" options (#3349) are wider than a 22rem card, so the row runs into the next card (the screenshot); on a phone
  the same happens to the screen's edge.
- The Display card starts with the "Arena" select: every level drawn in the arena of a level with gold on it
  (`SETTINGS.arena`, `CampaignService.activeArena`, `ArenaStage.theme`). Its options come from the engine's
  `arenaLocks`/`arenaLockText`/`activeArena` (`unlocks.ts`), and a gold medallion names "Arena <level>" among the
  cosmetics a match opened (`newCosmeticTexts`, shown on the result).
- Escape and the header's back button leave a screen to its parent (`PlayFlow.back`, `parentScreen`); while a match
  is paused, the settings open over the pause menu and lead back to it.

## Non-goals

- No new setting and no change to what any remaining setting does, stores or reports.
- The colony colours as earned cosmetics stay as they are.
- No routes or URLs for the subpages: the game keeps one URL; the screen view counted stays `settings` (subpages are
  not counted apart).
- Nothing in the arena's look itself: each level keeps its own arena, as it does today for anybody who never picked
  one.

## Decisions

1. **An overview, then one page per group.** Opening the settings shows the title "Settings" and one tile per group,
   each a button with an icon, the group's name and one line saying what is in it (Display: resolutions, vaporizing,
   the fronts, the intro film; Sound: sound, music, effects, vibration; Controls: the keys of both players; Screen:
   frame rate, simulation, fullscreen; Matches: recording and saving; Privacy: usage statistics; Language). A tile
   opens its page: the header's back button then reads "Settings" and leads to the overview, whose back button leads
   where it does today (the menu, or the pause menu while a match is paused). Reasons:
   - It is what the user asked for ("Subpages"), and each page is short enough to read in one look, also on a phone.
   - The groups are the ones the cards have today, so nothing moves to a place the player would not look for it.
   - Tabs (as the leaderboards have) were weighed: seven tabs do not fit a phone's width and would scroll sideways.
2. **The open page lives in `PlayFlow`, next to the open screen.** `PlayFlow.settingsPage` (null for the overview)
   is set by the tiles and cleared whenever another screen opens. `PlayFlow.back()` from a settings page goes to the
   overview, so Escape and the back button do the same, as they do on every other screen; `backLabel` names
   "Settings" there. The settings screen stays one `MenuScreen` (`settings`), so the pause menu, the screen views and
   `opensFrom` keep working unchanged. Each step plays the navigation sound, as opening a screen does.
3. **Each page is a component of its own** under `menu/settings/` (`display-settings`, `sound-settings`,
   `screen-settings`, `matches-settings`, `privacy-settings`, `language-settings`; Controls is the existing
   `ControlsSettingsComponent`), and `SettingsComponent` keeps only the header, the overview and the switch between the
   pages, passing each page the inputs and outputs it needs. This splits the 350-line template and the component's
   mixed fields into units with one job, as the repo's engineering rules ask.
4. **Option rows wrap.** Every button toggle group on the settings pages may wrap onto a second line and is never wider
   than its page (`flex-wrap: wrap; max-width: 100%`), so no option row can run out of its panel at any width. A page
   is one panel of at most 44rem, centred under the header, so a wide screen gets no line too long to read.
5. **The arena picker goes, and so do the earned arenas.** Removed: the select and its texts (`settings.display.arena`,
   `ownArena`), the setting `arena` from `SETTINGS`, `CampaignService.activeArena`, `ProgressService.arenaLocks`, the
   engine's `arenaLocks`, `arenaLockTexts`, `arenaLockText`, `activeArena`, the arenas in `newCosmetics(Texts)` and the
   text `game.unlocks.arena` (and `goldOn`, which only the arena lock used). `ArenaStage.theme` is the board level's
   own theme. Reasons:
   - Without the picker an earned arena can be used nowhere: "Arena Hourglass" on the result screen would promise a
     reward that does not exist.
   - Leaving the functions in place would be dead code.
   - A stored `arena` entry on a device is then a key nobody reads: `GameSettingsService` reads only the keys of
     `SETTINGS`, so it is ignored, and the next write of the settings drops it. No migration is needed.
6. **The hint that the resolutions wait for the next match** stays on the Display page, where those options are.

## Acceptance

1. Opening the settings shows the overview with a tile per group (Privacy only where the game measures); no settings
   control is on it.
2. Each tile opens its page with exactly the controls its card has today (Display without the arena picker); the
   controls work as before.
3. On a page the back button reads "Settings" and returns to the overview; Escape does the same. From the overview,
   back and Escape lead to the menu, or to the pause menu while a match is paused.
4. Opening the settings again (from the menu or the pause menu) starts on the overview.
5. No option row runs out of its page: at 360px and at 1920px width, every button toggle group lies within its panel
   (checked in the running app, and by a layout check where the unit tests can measure it).
6. The "Arena" picker is gone in English and German; no result screen names an arena among the cosmetics a match
   opened; every level is drawn in its own arena, also on a device that had stored an `arena` choice.
7. `nx test`, `lint`, `lint-templates` and the build of `feat-lazy-bacteria-game`, `feat-shared-bacteria-engine` and
   `bacteria-game-remote` are green.

## Open questions

- None that blocks the build. The tile texts above are a proposal; the user may word them otherwise.
