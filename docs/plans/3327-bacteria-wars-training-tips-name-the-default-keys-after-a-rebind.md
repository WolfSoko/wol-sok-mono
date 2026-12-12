# Plan #3327: training tips name the keys in force

Spec: [docs/specs/3327-bacteria-wars-training-tips-name-the-default-keys-after-a-rebind.md](../specs/3327-bacteria-wars-training-tips-name-the-default-keys-after-a-rebind.md).

The game lib is `libs/features/lazy/bacteria-game` (project
`feat-lazy-bacteria-game`), the engine `libs/features/bacteria-engine` (project
`feat-shared-bacteria-engine`). Paths below without a lib are in the game
lib's `src/lib/`.

## Task 1: move the tips into the game's `trainingTips` area

- Files: `libs/features/bacteria-engine/src/lib/i18n/en/training.ts`
  (drop the five `tip` entries, update the header comment),
  `i18n/texts/en/training-tips.ts` and `i18n/texts/de/training-tips.ts`
  (new: `missions.<id>` with today's texts, plus `arrows`),
  `i18n/texts/de/training.ts` (drop the `tip` entries),
  `i18n/texts/dictionaries.ts` (merge the area), `i18n/game-texts.ts`
  (`missionKeys(id).tip` is `trainingTips.missions.${id}`).
- Tests (first): in `i18n/game-texts.spec.ts`, every mission's tip key
  resolves in English and German, and `ENGINE_EN.training.missions.<id>`
  carries no `tip`.
- Commit: `refactor(feat-lazy-bacteria-game): training tips move from the engine into the game's texts`
  (it touches the engine, so the commit names the game lib, where the
  texts now live).

## Task 2: `trainingTipParams` from the bindings in force

- Files: `controls/training-tip-params.ts` (new pure function,
  `trainingTipParams(table, layout, t)` → `{ steerLeft, steerRight, boost }`,
  built on `steeringText` and `inputText`).
- Tests (first): `controls/training-tip-params.spec.ts`: defaults give
  `W A S D`, the arrow word and `Space`; a rebound left steering, a rebound
  right steering (no longer the arrows), a rebound left boost (a key and a
  mouse button) and a layout map (AZERTY `KeyW` → Z) show the new inputs.
- Commit: `feat(feat-lazy-bacteria-game): training tip params from the control bindings`

## Task 3: placeholders in the tips, rendered on the briefing

- Files: `i18n/texts/en/training-tips.ts`, `i18n/texts/de/training-tips.ts`
  (the `steer` and `boost` tips take `{steerLeft}`, `{steerRight}`,
  `{boost}`), `menu/new-game/new-game.component.ts` (inject
  `ControlBindings`, call `loadLayout()`, add `tipParams` to `mission()`),
  `menu/new-game/new-game.component.html` (`brief.tip | t: brief.tipParams`).
- Tests (first): `i18n/game-texts.spec.ts`: each `trainingTips` text has
  the same placeholders in English and German.
  `menu/new-game/new-game.component.spec.ts`: the `steer` and `boost`
  briefings show the default keys, and after `ControlBindings.set` with a
  rebound left steering and boost they show the new keys and not the old
  ones, in English and in German.
- Commit: `fix(feat-lazy-bacteria-game): training tips name the keys in force after a rebind (#3327)`

## Task 4: checks and docs

- Run `npx nx format:write`, then `npx nx affected -t lint,lint-templates,test,typecheck-specs`
  (game lib and engine at least; the engine's `perf` input set includes
  `i18n/`, so its bench reruns in CI).
- The game lib's `CLAUDE.md` "Texts" section: one line that the training
  tips are the game's area `trainingTips`, filled from the bindings.
- Commit with task 3 or as `docs(feat-lazy-bacteria-game): …` if separate.
