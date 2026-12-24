# Bacteria engine

Rules for working on `libs/features/bacteria-engine`
(`feat-shared-bacteria-engine`), on top of the repo's `CLAUDE.md` and the
game lib's (`libs/features/lazy/bacteria-game/CLAUDE.md`), whose rules on
determinism, replays, balance and texts hold here too.

- The engine is the game without Angular: the match (`state/match/match-engine.ts`),
  both simulations, replays, levels, progress, achievements, its English
  texts and `GameText` (`i18n/`). The generic language helpers
  (`translate`, `Dictionary`, `Language`, `LOCALES`, …) are
  `@wolsok/utils-i18n`'s (`libs/utils/i18n`), which the engine imports. The game, its Cloud Functions
  (`apps/bacteria-wars-functions`) and the admin area play the same code.
- **Texts:** the engine holds only the English it renders into its state
  through `english()` (`ENGINE_EN` in `i18n/engine-texts.ts`: the areas
  `achievements`, `game`, `levels`, `training` under `i18n/en/`). Every
  other text, and all German, is the game's (`feat-lazy-bacteria-game`,
  `src/lib/i18n/texts/`), so a copy edit there reruns none of the engine's
  gates and deploys no function ([#3103](https://github.com/WolfSoko/wol-sok-mono/issues/3103)). A key the engine builds goes into
  one of its four areas; `GameText<K>` is typed by the engine's keys
  (`EngineTextKey`) by default, the game widens it to its own.
- **Node only.** Nothing here imports Angular, NgRx, RxJS, Firebase, the
  DOM, `feat-bacteria-rendering` or `feat-bacteria-sound`. An oxlint override in
  `.oxlintrc.json` guards the imports, Jest runs every spec in Node
  (`testEnvironment: 'node'`), and `engine-bundle.spec.ts` bundles
  `src/index.ts`, `src/cloud.ts` and `src/gpu.ts` to prove it. Browser-only code goes
  elsewhere: WebGL and canvas into `feat-bacteria-rendering`, Web Audio
  into `feat-bacteria-sound`, the rest into the game lib.
- `src/index.ts` is the main entry (`@wolsok/feat-shared-bacteria-engine`):
  named exports, no `export *`. Nothing outside this lib imports a path
  inside it, and the main entry, `/cloud` and `/gpu` export only names
  something outside the engine imports: a name enters one with its first
  consumer (the engine's own specs take it by relative path). A new export goes into
  the index, unless it is declared
  - under `state/cloud/`: the cloud contract (the documents, ids, parsers
    and sorts the game, the functions and the admin share) is
    `@wolsok/feat-shared-bacteria-engine/cloud` (`src/cloud.ts`) only;
  - under `state/simulation/gpu-int/`, `state/simulation/grid/` or in
    `state/simulation/grid-format.ts`: the GPU mirror of the simulation
    (ADR 0015) is `@wolsok/feat-shared-bacteria-engine/gpu` (`src/gpu.ts`)
    only, taken by `feat-bacteria-rendering` and specs;
  - in `lib/site/` (`/site`, the site's paths and URLs and the id of its
    loading splash, `SPLASH_ID`, which the admin area takes too, #3218), in
    `lib/i18n/engine-texts.ts` (`/texts`, `ENGINE_EN`) or in
    `lib/state/is-object.ts` (`/guards`): the game's start (`app.routes.ts`,
    the footer, the dictionaries, the install offer) takes these, and the
    main entry would put the whole engine into the start's chunks, so every
    engine change renamed them ([#3427](https://github.com/WolfSoko/wol-sok-mono/issues/3427)).
    `tools/bacteria-game/check-stable-chunks.mjs` fails the game's build when
    the start holds other engine code.

  All are ng-packagr secondary entries (`cloud/ng-package.json`,
  `gpu/ng-package.json`, `site/ng-package.json`, `texts/ng-package.json`,
  `guards/ng-package.json`), since the game lib's and the rendering lib's
  `build` compile against the engine's `dist`. Each entry's `dist` holds a
  second copy of what its folder imports, so a `/cloud` or `/gpu`
  signature takes and returns plain data and interfaces, never one of the
  main entry's classes (a class with private members would clash with the
  main entry's copy in a consumer's `build`); `entries.spec.ts` keeps the
  entries apart. Spec fixtures (`aMatchRecord`,
  `recordedReplay`) are `@wolsok/feat-shared-bacteria-engine/testing`, for
  specs only. The balance lab (`state/balance/`, with the calibration's
  `SKILL` and `strengthOf`) is `@wolsok/feat-shared-bacteria-engine/balance`
  (`src/balance.ts`), for the scripts in `tools/bacteria-game/balance/`
  only; what they share with the game comes from the main entry.

- The targets `balance-check`, `balance` (ADR 0016) and `perf` (ADR 0014,
  `tools/perf/engine-bench.mjs`) live here, since they play the engine.
  `perf` reads only the folders the main entry bundles (its list in
  `project.json`), the engine's `tsconfig.json` and `package.json`,
  `.nvmrc` and the bench's own files, the reference engine among them; `perf-inputs.spec.ts` bundles the
  entry `tools/perf/engine-bench.json` names and fails on a file no input
  names. A new folder the main entry reaches goes into that list, a new
  file the result depends on beside the bundle into `reads`.
- The goldens (`state/replay/golden-replay.json`, `SELF_TEST_GOLDEN`) are guarded
  by their specs here; the GPU cross-check, which needs `gl/`, lives in
  `feat-bacteria-rendering` (`libs/features/bacteria-rendering/gpu-crosscheck/`)
  and imports the engine.
