# Spec: Bacteria Wars: configurable controls (key and mouse bindings) ([#3317](https://github.com/WolfSoko/wol-sok-mono/issues/3317))

## Goal

Players change the keyboard and mouse bindings for steering (up, down, left,
right), boost and weapon, per player seat (left and right player), in the
game's settings. The bindings stay on the device, the help screen shows the
bindings in force, and one button brings back today's defaults.

## Today

- Left seat: W A S D steer, Space boosts, E fires the weapon.
- Right seat: the arrow keys steer, Enter boosts, the right Shift fires.
- With one local human the right seat's keys also work for that human.
- Steering matches `KeyboardEvent.key` in lower case (`player.service.ts`,
  `KEY_SETS`), boost and weapon in `colony-stats.ts`
  (`humanForBoostKey`, `humanForWeaponKey`, `humanAt`), the dispatch in
  `stage/stage-input.ts`. No mouse button fires anything; the left button
  drags the crosshair, the wheel zooms.
- `ColonyStats.boostKey` is computed but rendered nowhere.

## Non-goals

- Gamepads, touch layout (#3257 covers touch), more than two seats.
- More than one binding per action (no "alternative key").
- Binding P (pause), F (fullscreen), Escape or Tab: they keep their fixed
  meaning.
- Binding mouse movement or the wheel; the left mouse button keeps dragging
  the crosshair.
- Syncing bindings between devices or accounts.
- Anything in the simulation, replays, online lockstep or balance: bindings
  only decide which local input becomes which seat's steering, boost or
  weapon; what reaches the engine is unchanged.

## Decisions

1. **Where in the UI**: a new section "Controls" ("Steuerung") in the
   Settings screen, after "Sound". It is a component of its own
   (`feat-lazy-bac-game-controls-settings`), so `settings.component.html`
   (320 lines) does not grow by a table. Per seat (headed by the seat's
   name, "Left player" / "Right player" as the colour picker calls them) one
   row per action: up, down, left, right, boost, weapon, each with a button
   showing the bound input. A "Reset to defaults" button sits under the
   table. Reason: Settings is where players look for it, and it is reachable
   from the main menu and the pause menu alike.
2. **Rebinding**: activating a binding's button puts it into listening
   mode ("Press a key…", `aria-live`). The next key binds it; a middle,
   right, back or forward mouse button pressed on the button binds that
   button (boost and weapon only); Escape, the left button elsewhere or the
   button losing focus cancels. The capture stops the event, so the stage's
   document listener never sees it (F would toggle fullscreen otherwise).
   Reason: the usual pattern of game settings, fully keyboard operable.
3. **Keys by physical position**: a binding stores `KeyboardEvent.code`
   (`KeyW`, `ArrowUp`, `Space`, `ShiftRight`), not `key`. Reason: the right
   Shift is a code anyway, a held key's `key` changes with Shift held (W vs
   w) or with the layout, and codes keep W A S D in the same place on every
   layout. The input's label comes from a pure `inputLabel(code)` ("W", "↑",
   "Space"/"Leertaste", "Right Shift"/"Shift rechts", "Num 8",
   "Middle mouse button"/"Mittlere Maustaste"…), using
   `navigator.keyboard.getLayoutMap()` for letter keys where the browser
   offers it, so an AZERTY player sees Z for `KeyW`.
4. **Mouse buttons**: boost and weapon may be bound to the middle, right,
   back and forward buttons (`Mouse1` to `Mouse4`, after
   `PointerEvent.button`); steering may not, since a button has no
   direction. Defaults bind no mouse button (as today). During a match the
   stage then prevents the context menu and the browser's back/forward for a
   bound button pressed on the arena; unbound buttons keep the browser's
   behaviour.
5. **Storage**: one more entry `controls` in the device settings table
   (`settings/setting-table.ts`), so it is stored with the others under
   `bacteria-game.settings` through `DeviceStorage`. Stored shape:
   `{ left: { up, down, left, right, boost, weapon }, right: { … } }`, each
   an input code string. Its parser takes each valid entry and falls back to
   the default for a missing or invalid one; a stored table with a duplicate
   (another tab wrote an older shape) is repaired by keeping the first and
   giving the later one its default if free, else leaving defaults whole.
   Not reported to the statistics (`reported` unset), so the privacy policy
   stays as it is.
6. **Conflicts: swap**. Every input belongs to at most one action of both
   seats. Binding an input another action holds swaps them: that action takes
   the input this one had, and a short note says so ("E now fires the right
   player's weapon. Their old key Right Shift moved to …", shortened in the
   texts). Reason: nothing ever ends up unbound, and no dialog is needed.
   P, F, Escape and Tab are refused with a note ("P pauses the game").
7. **Spare keys**: unchanged rule. With one local human the right seat's
   bindings also work for that human; with two, each seat's for its own.
8. **Reset**: "Reset to defaults" restores both seats to today's bindings at
   once (no confirmation, it is undone by rebinding), and is disabled while
   the bindings are the defaults.
9. **Help texts**: the help screen's keyboard section renders from the
   bindings in force: per seat "{name}: steer with W A S D, boost with
   Space, weapon with E" (inputs in `<kbd>`, the four steering inputs shown
   as one group when they are W A S D or the arrows, else one by one), the
   line on the spare keys, and P/Esc/F as today. The fixed
   `controls.weaponKeys` sentence goes; the weapon line says only a match
   against the computer arms anyone, as now. English and German.
10. **Design**: a pure module `controls/control-bindings.ts` (types,
    defaults, parse, `rebind` with swap, reserved check, lookup of seat and
    action for an input) and `controls/input-label.ts`; a root service
    `ControlBindings` (signal of the bindings, set by `GameSettingsService`
    on restore and on change, like the language) that `StageInput` and
    `PlayerService` read. `keysPressed` in the store holds codes;
    `PlayerService` derives each seat's steering from the bindings instead of
    `KEY_SETS`; `humanForBoostKey`/`humanForWeaponKey` become one
    `humanForInput(humans, bindings, input, action)` beside `humanAt`. The
    unrendered `ColonyStats.boostKey` goes.

## Acceptance

1. Defaults play exactly as today: W A S D/Space/E for the left seat, the
   arrows/Enter/right Shift for the right, spare keys for a single human
   (unit tests of the lookup and of `PlayerService` steering; existing e2e
   boost spec green).
2. In Settings → Controls each seat shows six bindings; rebinding a key
   takes effect in the next match and after a reload (unit + component
   spec; manual check in the running app).
3. Binding an input another action holds swaps the two and says so;
   P/F/Escape/Tab are refused with a note (unit + component spec).
4. Boost and weapon accept middle/right/back/forward mouse buttons; a bound
   right button pressed on the arena in a match fires and opens no context
   menu (unit spec of `StageInput`; manual check).
5. "Reset to defaults" restores today's bindings and is disabled while they
   are in force (component spec).
6. Stored bindings that are missing, partial or invalid read as defaults
   where invalid, and nothing throws (parser spec).
7. The help screen shows the bindings in force, in English and German
   (help component spec for a changed binding in both languages).
8. Capturing a key in Settings neither toggles fullscreen (F refused, and
   the event never reaches the stage) nor pauses.
9. Lint, template lint, tests and spec typecheck of the game lib green; the
   game's budgets hold.

## Open questions

- Whether a third seat or gamepads are wanted later: kept out, the table
  shape (`left`/`right` keys) leaves room for more seats.
