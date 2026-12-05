# Plan: Bacteria Wars, move the arena picker out of the settings (level selection or online matches) (#3361)

Spec: `docs/specs/3361-bacteria-wars-move-the-arena-picker-out-of-the-settings-level-selection-or-online-matches.md`.
One PR, branch `3361-arena-picker-new-game`, test first per task. Game lib paths below are under
`libs/features/lazy/bacteria-game/src/lib/`. Before each commit: `npx nx format:write`, then
`npx nx affected -t lint,lint-templates,test,typecheck-specs`.

## 1. The online message `arena` (feature `arena`)

- Files: `net/net-message.ts` (+ `net-message.spec.ts`), `net/online-match.service.ts` (+ spec).
- `NET_FEATURES` gains `'arena'`; `NetMessage` gains `{ k: 'arena'; levelId: string; arena: string | null }`
  (`RoomArena` type); `parseNetMessage` reads it (a level that plays online, else the message is dropped; an arena that
  is no level id reads as null). `OnlineMatchService.sendArena(word)` sends it only to a peer that has the feature and
  only as host; a received one becomes the event `{ type: 'arena'; arena: RoomArena }`.
- Specs: parse round trip, malformed and unknown values; `sendArena` sends to a peer with the feature, not to one
  without, not from the guest; the guest gets the event (paired transport).
- Commit: `feat(feat-lazy-bacteria-game): online message for the host's arena (#3361)`

## 2. `ArenaChoice`: the pick, the host's word and what the stage draws

- Files: `arena-choice.ts` (+ `arena-choice.spec.ts`), `campaign.service.ts` (+ spec), `stage/arena-stage.ts`
  (+ spec).
- Pure `drawnArena({ kind, freePlay, online, pick, heard, setupLevelId, locks })`: campaign → null; online guest →
  the heard arena while it names the seat's level; else the pick while it names the setup's level and is earned
  (`activeArena`).
- Root `ArenaChoice`: `pick(arena | null)` stores `{ levelId: store.levelId(), arena }` in memory; `picked` (the
  select's value for the setup's level, null otherwise); `drawn`; online like `GuestRoom`: the host sends its word on
  `connected` and whenever it changes (effect on the word for the seat's level), the guest keeps what it heard, both
  cleared on `connected`/`ended`.
- `ArenaStage.theme` reads `ArenaChoice.drawn()`; `CampaignService.activeArena` goes.
- Specs: `drawnArena` table (campaign, free play, daily/endless keep the pick, another level drops it, locked pick,
  guest heard for its level only, host); the service against `pairedTransport()` with two services: the guest draws
  the host's pick, a level change resets it on both; the stage's theme follows `drawn`.
- Commit: `feat(feat-lazy-bacteria-game): pick the arena per level, the host for both online (#3361)`

## 3. The select on the briefing and in the online room

- Files: `menu/arena-select.component.ts` (+ spec; the `mat-select` moved out of the display settings, inputs
  `value`, `locks`, `disabled`, output `pick`), `menu/new-game.component.*` (+ spec), `menu/online-room.component.*`
  (+ spec), `bacteria-game.component.html` (+ spec), `i18n/texts/{en,de}/new-game.ts` (keys `newGame.arena`,
  `newGame.ownArena`).
- New game: the select in the setup column of the start step for every kind but `campaign` (online: inside the room,
  not above the lobby); inputs `arena` and `arenaLocks`, output `arenaChange`, wired to `ArenaChoice`.
- Online room: the host gets the select beside "Pick the next level"; the guest sees the host's arena as text.
- Specs: shown per kind, hidden in the campaign, picking emits, locked options disabled with their lock text; room:
  host select, guest read-only line.
- Commit: `feat(feat-lazy-bacteria-game): arena select on the new game briefing and in the online room (#3361)`

## 4. The briefing and the room's next level show the chosen arena

- Files: `libs/features/bacteria-rendering/src/lib/arena/level-preview.ts` (+ spec: `levelPreviewScene(levelId,
  arenaId = levelId)`), `menu/level-preview.service.ts` (+ spec: cache keyed per level and arena),
  `menu/level-preview.component.ts` (input `arena`), `menu/menu-cards.ts` (`levelColors(id, arenaId)`),
  `menu/new-game.component.ts`, `menu/online-room.component.ts`.
- Specs: the scene's theme is the arena's; two arenas of one level are two pictures; the briefing's colours follow the
  pick.
- Commit: `feat(feat-lazy-bacteria-game): briefing preview in the chosen arena (#3361)`

## 5. Take the picker out of the settings

Landed with task 2: `ArenaChoice` replaced `CampaignService.activeArena`, which the old select read, so no commit
kept a select that no longer drew anything.

- Files: `menu/settings/display-settings.component.*`, `menu/settings.component.*`, `bacteria-game.component.html`,
  `settings/setting-table.ts` (+ `setting-table.spec.ts`, `device-settings.spec.ts`, `settings.service.spec.ts`),
  `i18n/texts/{en,de}/settings.ts` (drop `display.arena`, `display.ownArena`; overview line without the arena),
  `bacteria-game.component.spec.ts`.
- `SETTINGS.arena` goes; a stored `arena` is ignored (spec: restoring a stored value changes nothing, the next write
  leaves it out).
- Commit: `refactor(feat-lazy-bacteria-game): arena picker leaves the display settings (#3361)`

## 6. Docs and check in the running app

- Files: `libs/features/lazy/bacteria-game/CLAUDE.md` (a short "Arena choice" section: `ArenaChoice`, the campaign
  rule, feature `arena`).
- Run `nx run bacteria-game-remote:serve` (or `serve-e2e`), check acceptance 1 to 5 with Playwright, screenshots for
  the PR.
- Commit: `docs(feat-lazy-bacteria-game): the arena choice (#3361)`
