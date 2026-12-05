# Bacteria Wars: move the arena picker out of the settings (level selection or online matches) (#3361)

Issue: [#3361](https://github.com/WolfSoko/wol-sok-mono/issues/3361), split out of
[#3360](https://github.com/WolfSoko/wol-sok-mono/issues/3360) by the user's decision on request 2217 ("Create an Issue
for the arena picker. Maybe it should move to the Level Selection or online matches").

## Goal

The player picks the arena a match is drawn in where the match is set up, not among the device settings: on the New
game screen's briefing, for the level just chosen, and online in the room, where the host picks it for both players.

## What the game does today

- Settings → Display starts with an "Arena" select ("Each level its own" or a level's arena), the device setting
  `arena` (`settings/setting-table.ts`). Every level is then drawn in that arena, as long as the player has earned it
  with a gold medallion on its level (`CampaignService.activeArena`, the engine's `activeArena`/`arenaLocks`,
  `state/progress/unlocks.ts`).
- The arena is only the look and sound of the stage (`ArenaStage.theme`, `arenaTheme(...)`): never the simulation, so
  replays, lockstep and ranked matches do not depend on it.
- A first gold medallion names "<level> arena" among the cosmetics a match opened (`newCosmeticTexts`), and a locked
  option says "Gold on <level>" (`arenaLockText`).
- The New game screen (`menu/new-game.component.*`) ends with the "start" step: the briefing (level picture, title,
  facts) beside the setup column (opponent, difficulty, series, Start). Online, that step holds the lobby and the
  online room (`menu/online-room.component.*`), where the host picks the next level and the guest wishes one (feature
  `room`).

## Decisions (grilling, requests 2259, 2264, 2268 and 2269)

1. **The select moves to the New game briefing step, and leaves Settings → Display.** It shows for every mode that
   reaches the step (free play, daily, endless, training, two players, online) except the campaign. The overview line
   of Display no longer names the arena. (User, request 2264.)
2. **Campaign matches always draw the level's own arena.** No select there, and no pick applies to them. A campaign
   match is a match against the computer with free play off (`matchRules().kind === 'vs-computer'` and
   `freePlay` false), which the stage can tell without the flows. (User, request 2264, confirmed in 2269.)
3. **A pick per level, not remembered.** Whenever another level is set for the next match, the select starts on "Each
   level its own". A pick holds for the level it was made for: "Again" keeps it, "Next level" or picking a new level
   starts over. Nothing is stored: the device setting `arena` goes away; a stored value is ignored and dropped with
   the next write, so nothing migrates. (User, requests 2268 and 2269; supersedes the manager's "keep the setting" of
   request 2259, which assumed a remembered choice.)
4. **Modes without a level choice apply the pick to their matches.** The daily level, endless runs and the training
   pick their level themselves (`OneMatch`), so the pick is tied to the setup's level (`store.levelId`), which those
   modes leave alone: the pick made on their briefing holds for every match of the mode, every level of an endless
   run included, until a level is picked. (User, request 2268: "with a fallback for modes without a fixed level".)
5. **Online, the host picks for both.** The host picks the arena in the online room, beside the level, from the arenas
   the host has earned; the guest's device draws the host's pick, earned there or not, and shows it read-only. It
   travels as a new online feature, `arena` (`NET_FEATURES`): the host sends `{ k: 'arena', levelId, arena }` to a
   peer that named the feature, once connected and on every change. The guest takes it only for the level it names,
   so a pick never outlives its level, whatever order `setup` and `arena` arrive in. An older client neither sends nor
   reads it: its matches draw each level's own arena on both sides as before (the guest of an older host) or the
   guest's own look (an older guest). A level or arena this build does not know reads as "Each level its own". The
   host's pick follows decision 3 (another level starts over). (User, request 2269: "The host picks for both, in this
   ticket".)
6. **Earned arenas stay as they are**: the gold medallion opens a level's arena, the result screen names "<level>
   arena", locked options say "Gold on <level>". (Manager, request 2259.)
7. **The briefing shows the chosen arena.** The briefing's picture and colours, and the online room's next-level card,
   follow the pick: the level preview takes the arena it is drawn in (`levelPreviewScene(levelId, arenaId)`), cached
   per level and arena. The level cards of the map keep each level's own look. (Manager, request 2259.)
8. **One root service owns the pick**, `ArenaChoice` (`arena-choice.ts`): the pick for the setup's level, the host's
   word heard online, what the stage draws (`drawn`, replacing `CampaignService.activeArena`) and the online sync,
   built like `GuestRoom`. It sits below the stage services, so `ArenaStage` reads it without depending on the flows.
   The rule of what is drawn is a pure function (`drawnArena`), tested on its own.

## Non-goals

- No arena in replays: the replay viewer and `/watch` keep drawing the level's own arena (the pick is not recorded).
- No new way to earn arenas, no arenas for generated levels, no change to the colony colours.
- No arena select on the level map step or on the result screen.
- No change to the simulation, the balance, `NET_VERSION` or ranked play.
- No analytics event for the pick.

## Acceptance

1. Settings → Display has no Arena select, and its overview line does not name the arena.
2. The New game briefing step shows an "Arena" select ("Each level its own" and every level, locked ones disabled with
   "Gold on <level>") in free play, daily, endless, training and two players, and not in the campaign.
3. Picking an earned arena there draws the next match in it; the briefing's picture and colours show it before Start.
4. Picking another level (or "Next level" on the result screen) resets the select to "Each level its own"; "Again"
   keeps the pick. A reload of the page starts on "Each level its own".
5. A campaign match (also "Continue" from the main menu) draws the level's own arena whatever was picked elsewhere.
6. An endless run and the daily level draw the pick on every match until a level is picked.
7. Online, the host's room shows an Arena select beside the level choice; the guest sees the host's pick read-only, and
   the guest's stage draws it. Changing the level resets the host's pick on both devices. A peer without the feature
   gets no `arena` message.
8. `parseNetMessage` reads an `arena` message and drops a malformed one; an unknown level or arena reads as null.
9. The earned-arena texts (result screen, lock texts) are unchanged.
10. `nx test`, `typecheck-specs`, `lint`, `lint-templates` and the build of `feat-lazy-bacteria-game`,
    `feat-bacteria-rendering` and `bacteria-game-remote` are green; the running app shows points 1 to 5.

## Open questions

None left; decisions 1 to 5 came from the user, 6 to 8 from the manager.
