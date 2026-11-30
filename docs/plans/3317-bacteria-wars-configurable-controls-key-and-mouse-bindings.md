# Plan: Bacteria Wars: configurable controls ([#3317](https://github.com/WolfSoko/wol-sok-mono/issues/3317))

Spec: `docs/specs/3317-bacteria-wars-configurable-controls-key-and-mouse-bindings.md`.
All paths below are in `libs/features/lazy/bacteria-game/src/lib/`. Each task
is test first; before each commit `npx nx format:write` and
`npx nx affected -t lint,lint-templates`, and the game lib's tests.

## 1. The bindings model

- `controls/control-bindings.spec.ts` (red), then `controls/control-bindings.ts`:
  `Seat` (`'left' | 'right'`), `ControlAction` (`up`, `down`, `left`,
  `right`, `boost`, `weapon`), `ControlInput` (a key code or `Mouse1`..`Mouse4`),
  `SeatBindings`, `ControlBindingsTable`, `DEFAULT_CONTROL_BINDINGS`,
  `parseControlBindings(stored)` (invalid entries default, duplicates
  repaired), `rebind(table, seat, action, input)` returning the new table and
  the swapped slot or a refusal (`reserved`, `mouse-steering`), `isReserved`,
  `actionsFor(table, input)` (seat and action of an input),
  `sameBindings`.
- Commit: `feat(feat-lazy-bacteria-game): key and mouse binding model for configurable controls`.

## 2. Labels

- `controls/input-label.spec.ts` (red), then `controls/input-label.ts`:
  `inputLabel(input, layout?)` returning either a literal label or a
  translation key (Space, Enter, Shift sides, mouse buttons, arrows, Num);
  texts in `i18n/texts/{en,de}/controls.ts`.
- Commit: `feat(feat-lazy-bacteria-game): labels of keys and mouse buttons`.

## 3. Store and service

- `controls` entry in `settings/setting-table.ts` (spec: default, parse).
- `controls/control-bindings.service.ts` (`ControlBindings`, root: signal
  `table`, `set`) with its spec; `GameSettingsService` syncs it on restore
  and on `set('controls', …)` (settings.service spec).
- Commit: `feat(feat-lazy-bacteria-game): keep the control bindings among the device settings`.

## 4. Input dispatch on the bindings

- `colony-stats.ts`: replace `humanForBoostKey`/`humanForWeaponKey` and the
  weapon/boost key constants by `humanForInput(humans, table, input, action)`;
  remove `ColonyStats.boostKey` and `boostKeyOf` (specs updated).
- `stage/stage-input.ts`: key events by `event.code`; `keysPressed` holds
  codes; boost/weapon through `humanForInput`; P still by key in
  `GameStateService.addKeyPress`; pointer buttons other than the left one
  fire a bound boost/weapon in a match, preventing the default; a
  `contextMenu` handler prevents the menu for a bound right button during a
  match (bacteria-game component host listener). Specs in
  `stage-input.spec.ts`.
- `state/player.service.ts`: steering sets from `ControlBindings` instead of
  `KEY_SETS` (spec: default steering as today, rebound key steers, spare
  set for a single human).
- Commit: `feat(feat-lazy-bacteria-game): play with the configured bindings`.

## 5. Settings section

- `controls/controls-settings.component.{ts,html,scss,spec.ts}`: table per
  seat, capture mode (keydown/pointerdown on the button, stopPropagation,
  Escape/blur cancels), swap/refusal note in an `aria-live` region, reset
  button. Rendered in `menu/settings.component.html` after Sound; texts
  `settings.controls.*` in en and de.
- Commit: `feat(feat-lazy-bacteria-game): controls section in the settings`.

## 6. Help texts

- `menu/help.component.{ts,html}` render the keyboard section from the
  bindings; drop `controls.weaponKeys` and the fixed `help.keyboard` pieces
  that no longer apply; en and de; help spec for a rebound key in both
  languages.
- Commit: `feat(feat-lazy-bacteria-game): help shows the bindings in force`.

## 7. Check

- `npx nx test feat-lazy-bacteria-game`, `typecheck-specs`, lint,
  `lint-templates`, `npx nx build bacteria-game-remote` (budgets), the
  boost e2e spec; manual check in the running app (rebind, reload, mouse
  button, help).
