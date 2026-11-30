# Plan: loading-wave: framework-free core, usable without Angular ([#3314](https://github.com/WolfSoko/wol-sok-mono/issues/3314))

Spec: `docs/specs/3314-loading-wave-framework-free-core-usable-without-angular.md`.

## 1. Move the sources into `core/` and `angular/`

- `git mv` every framework-free file of `libs/public/ws-loading-wave/src/lib/`
  (with its spec and mocks, `webgl/` included) to `src/core/`; directive,
  spinner and their specs to `src/angular/`.
- Split `loading-wave-options.ts`: types, defaults,
  `resolveLoadingWaveOptions`, `withoutUnset` into
  `core/loading-wave-options.ts`; `LOADING_WAVE_OPTIONS` and
  `provideLoadingWave` into `angular/provide-loading-wave.ts`; split the
  spec the same way.
- Update the relative imports, `src/index.ts` and `src/shaders.ts`.
- Check: `npx nx test ws-loading-wave` green, unchanged count of tests.
- Commit: `refactor(ws-loading-wave): split the sources into core and angular folders`.

## 2. `startLoadingWave` in the core, test first

- `src/core/start-loading-wave.spec.ts` (new, red): starts on a host
  (canvas behind it, `aria-busy`), `setLoading(false)` fades it out and
  removes the canvas with `'hide'`, `setOptions` restarts on another
  renderer preference, `activeRenderer()` and `onRendererChange` follow the
  renderer, `dispose()` removes canvas and `aria-busy`, unset `environment`
  takes the host's window (a jsdom host without WebGL or 2D context shows
  nothing and throws nothing).
- `src/core/start-loading-wave.ts` (new): the function and
  `LoadingWaveHandle`/`LoadingWaveHooks`, over `LoadingWave`.
- `loadingWaveSpinnerOptions(overrides?)` in `core/loading-wave-options.ts`
  with its spec (ripple from the middle, 1.2 s, overrides win, `undefined`
  keeps the ripple's).
- Commit: `feat(ws-loading-wave): startLoadingWave runs the wave without Angular`.

## 3. The `core` entry and the wrapper on top of it

- `core/ng-package.json` (entry `../src/core.ts`), `src/core.ts` (the
  spec's decision 3 list), `tsconfig.base.json` path
  `@wolsok/loading-wave/core`.
- Directive: `startLoadingWave` on the first `true`, then the handle;
  `LOADING_WAVE_ENVIRONMENT` optional and without factory. Spinner:
  `loadingWaveSpinnerOptions`. Both import the core only through
  `@wolsok/loading-wave/core`; `src/index.ts` re-exports the core's names
  from there.
- Checks: lib tests, `npx nx build ws-loading-wave` and a look at
  `dist/libs/public/ws-loading-wave/fesm2022/`: the primary bundle imports
  `@wolsok/loading-wave/core` and has no `class LoadingWave`, the core
  bundle has no `import`.
- As built: the core sits in `core/src/` (entry `core/src/index.ts`) and
  the five built-in shaders in `shaders/src/` (entry `shaders/src/index.ts`),
  not in `src/core/` and `src/shaders.ts`: ng-packagr compiles an entry only
  from the files below its entry file, and Nx's module boundaries accept a
  self-import by entry name only from outside an `ng-package.json` folder
  (spec, decision 6). `tools/angular-examples/check-lazy-shaders.mjs` takes
  the shaders entry's new path.
- Commit: `feat(ws-loading-wave): @wolsok/loading-wave/core entry under the Angular wrapper`.

## 4. Lint rules for the layout

- `.oxlintrc.json`: the two `no-restricted-imports` overrides of the spec's
  decision 5 (and one turning the rule off for `src/angular/**/*.spec.ts`).
- Check: a temporary relative core import in the directive and an
  `@angular/core` import in a core file each fail `npx nx lint
  ws-loading-wave`; reverted, it is green.
- Commit: `chore(ws-loading-wave): lint keeps the core free of Angular and imported by name`.

## 5. Package and docs

- `package.json`: description, keywords, optional peers `@angular/core`
  and `@angular/common`.
- `README.md`: "Without Angular" section (bundler, `main.ts` hand-over,
  import map), spinner options for a pre-Angular spinner.
- `apps/portfolio/src/app/projects.ts`: package description (en, de);
  CLAUDE.md line on the lib's spinner names the core.
- Commit: `docs(ws-loading-wave): document the framework-free core`.

## 6. Verify

- `npx nx affected -t lint,lint-templates,test,typecheck-specs,build`
  (in the background, output to `tmp/`), `npx nx format:check`.
- Build `angular-examples` (federation): `importmap.json` lists
  `@wolsok/loading-wave/core` once, `check-lazy-shaders` passes.
- Bundle the built package's `./core` export into one file with esbuild
  (the README's command); a plain HTML page maps it in an import map and
  opens in Playwright's Chromium: canvas present, no `@angular` request.
  The package's own modules carry extensionless relative imports, so the
  page cannot map them directly.
