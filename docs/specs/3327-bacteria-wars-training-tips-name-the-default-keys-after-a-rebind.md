# Spec #3327: training tips name the keys in force

Issue: [#3327](https://github.com/WolfSoko/wol-sok-mono/issues/3327).
Follows [#3317](https://github.com/WolfSoko/wol-sok-mono/issues/3317) /
PR [#3326](https://github.com/WolfSoko/wol-sok-mono/pull/3326) (configurable
controls).

## Goal

Since #3317 a player can rebind steering, boost and weapon per seat. The
training's mission tips still name the default keys ("use WASD, the arrow
keys or the stick", "Space, or the boost pad"). After a rebind they name
keys that no longer do anything. The tips show the keys actually bound, in
English and German, as the help screen does since PR #3326.

## Where the tip is shown and where its text lives

- The tip shows only on the New game briefing of a training mission:
  `menu/new-game/new-game.component.html` renders `brief.tip | t`, the key
  coming from `missionKeys(id).tip` (`i18n/game-texts.ts`) in the game lib.
  The engine never builds or renders a tip key. It builds and renders only
  the mission's title, description and goal (`state/levels/levels.ts`,
  `state/levels/training.ts`).
- The English text still sits in the engine's `training` area
  (`libs/features/bacteria-engine/src/lib/i18n/en/training.ts`,
  `missions.<id>.tip`), with the German one in the game's
  `i18n/texts/de/training.ts`. So the issue is right that today a change to
  the tip text touches the engine, but no engine code is involved.
- Two of the five tips name keys: `steer` (steering) and `boost` (boost).
  `feed`, `attack` and `fight` name none.
- A training match is played against the dummy or the computer, so one
  local human plays with both seats' inputs (`seatsOf` in
  `controls/seat-input.ts`). The help screen says the same: "Against the
  computer both sets are yours."

## Decisions

1. **Render the bound keys (option 2), not drop them (option 1).** A tip
   that names the key teaches the control right where it is needed. That is
   the point of the `steer` and `boost` missions. Pointing to the help
   screen instead would make a new player leave the briefing to find out
   what to press. The game already renders key labels from
   `ControlBindings` (`steeringText`, `inputText` in
   `controls/input-label.ts`, used by the help screen), so option 2 reuses
   that and adds no new label logic.
2. **Move the tips out of the engine into a game-owned area
   `trainingTips`.** The game's text rule says a text belongs to the
   engine only when the engine builds its key, and the engine never builds
   a tip key. Kept there, the placeholders the game fills would be an
   engine text depending on game data, and every later copy edit of a tip
   would run the engine's gates again (functions deploy, the bench's input
   `i18n/`, see [#3103](https://github.com/WolfSoko/wol-sok-mono/issues/3103)).
   Moving them changes the engine once (it deletes the five `tip` entries)
   and keeps it out of tip changes from then on. The new area is
   `en/training-tips.ts` and `de/training-tips.ts` in the game's
   `i18n/texts/`, merged in `dictionaries.ts`. The tips are under
   `trainingTips.missions.<id>`, beside a word `trainingTips.arrows` for
   the arrow keys in a sentence ("the arrow keys" / "die Pfeiltasten").
   `missionKeys(id).tip` points there. The German `de/training.ts` loses
   its `tip` entries with the English ones (its type requires it).
3. **Placeholders, filled from the bindings in force.** One pure function
   in the game's `controls/` folder, `trainingTipParams(table, layout, t)`,
   returns the params every tip is rendered with:
   - `steerLeft`: the left seat's steering, `steeringText(table.left, …)`
     ("W A S D" by default).
   - `steerRight`: the right seat's steering ("the arrow keys" by default,
     through `trainingTips.arrows`; four other keys are named one by one).
   - `boost`: the left seat's boost, `inputText(table.left.boost, …)`
     ("Space" / "Leertaste" by default; a mouse button gets its translated
     name).

   Tips:
   - `steer`: "Drag on the arena, or use {steerLeft}, {steerRight} or the
     stick." / "Zieh auf der Arena, oder nimm {steerLeft}, {steerRight}
     oder den Stick."
   - `boost`: "{boost}, or the boost pad on a touchscreen." / "{boost},
     oder das Boost-Feld auf dem Touchscreen."

   A tip without a placeholder ignores the params. Labels follow the
   keyboard's layout once the browser has said what it is
   (`ControlBindings.loadLayout()`, as on the help screen), so AZERTY shows
   Z Q S D.

4. **The boost tip names the left seat's boost only, as today.** The
   right seat's boost (Enter) works in training too, but today's tip
   leaves it out, and the acceptance asks the default text to read as it
   does today. The left seat is the main seat of a lone player (touch,
   help screen order). If that seat's boost is rebound, the tip shows the
   new input, so it never names a key that stopped working.
5. **The briefing computes the params, the template passes them to the
   `t` pipe.** `NewGameComponent.mission()` already builds the briefing.
   It gets `tipParams` from `trainingTipParams` over
   `ControlBindings.table()` and `.layout()`. The template renders
   `brief.tip | t: brief.tipParams`. The component file is already large
   (614 lines), so all the label work stays in the pure function.

## Non-goals

- The help screen texts (#3317 / PR #3326 covers them).
- New training missions or other training changes.
- Naming the right seat's boost (Enter) in the boost tip (decision 4).
- Gamepad or touch labels: the tips keep "the stick" and "the boost pad".

## Acceptance

1. After a player rebinds steering or boost (left or right seat), no
   training tip names a key the player no longer uses, in English and in
   German: the `steer` tip names the left and right seats' bound steering
   inputs, the `boost` tip the left seat's bound boost input.
2. With the default bindings the tips read as today or say the same in
   other words: "Drag on the arena, or use W A S D, the arrow keys or the
   stick." / "Space, or the boost pad on a touchscreen.", and in German
   "Zieh auf der Arena, oder nimm W A S D, die Pfeiltasten oder den
   Stick." / "Leertaste, oder das Boost-Feld auf dem Touchscreen."
3. Both languages stay in step: every tip has the same placeholders in
   English and German (a spec checks it), and every tip that changes in
   English changes in German too.
4. The engine no longer holds tip texts (`ENGINE_EN.training.missions.*`
   has no `tip`), and no file under the game's `src/lib/` imports a value
   from `i18n/texts/` (the existing lint rule stays green).

## Open questions

None. The issue's open choice is settled by decision 1.
