# Spec: loading-wave: framework-free core, usable without Angular ([#3314](https://github.com/WolfSoko/wol-sok-mono/issues/3314))

## Goal

A page can show the loading wave of `@wolsok/loading-wave` before Angular
has loaded (say while the Angular bundles download), from a core that
imports nothing of Angular. Angular apps keep the directive and the spinner,
which run on that same core, and an app that shows the wave first without
Angular and later with it loads the core once.

## Today

- The package (`libs/public/ws-loading-wave`, Nx project `ws-loading-wave`,
  version 0.0.5) has two entries: `@wolsok/loading-wave` (directive,
  spinner, options, `rippleShader`) and `@wolsok/loading-wave/shaders` (the
  five other built-in shaders).
- The wave itself is already free of Angular: `LoadingWave`
  (`src/lib/loading-wave.ts`) runs one host's wave over a `WaveEnvironment`
  (`src/lib/wave-environment.ts`), with the model, timeline and both
  renderers beside it. Angular is imported only by
  `loading-wave.directive.ts`, `loading-wave-spinner.component.ts` and
  `loading-wave-options.ts`, which mixes the plain options (types,
  defaults, `resolveLoadingWaveOptions`) with the DI token and
  `provideLoadingWave`.
- None of that is reachable without Angular: the only entry holding the
  core is the primary one, whose bundle imports `@angular/core` and
  `@angular/common`. `package.json` names `@angular/core` as a required
  peer and misses `@angular/common`, which the directive imports.

## Decisions

1. **The core is a secondary entry, `@wolsok/loading-wave/core`**, not a
   package of its own: it ships in the same package and release, needs no
   first manual publish or new trusted publisher (open question 4), and
   stays inside the one Nx project with the `published` tag (#3300).
   Its modules import nothing outside the entry; it works with any
   bundler. The published modules (`esm2022/core/`, from
   `ng-packagr-lite`) import each other by relative paths without a file
   extension, which a browser does not resolve, so a page without a
   bundler first bundles the entry into one file (the README's esbuild
   command) and maps that file in an import map.
2. **API: one function, `startLoadingWave(host, options?, hooks?)`**,
   returning a `LoadingWaveHandle`:
   - starts the wave on `host` at once (loading), with `options` resolved
     over `DEFAULT_LOADING_WAVE_OPTIONS` as the directive does;
   - `setLoading(loading)`: `false` fades it out (`afterLoading`), `true`
     starts it again;
   - `setOptions(options)`: new options, applied as the directive applies
     them (look in place, a new renderer or shader starts over);
   - `activeRenderer()`: `'webgl'`, `'canvas'` or `null`;
   - `dispose()`: removes the canvas and stops every observer at once.
   - `hooks`: `onRendererChange(kind)` and `environment` (the browser APIs
     the wave runs on; unset, the host's window; for tests).
     No custom element: it would need its own attribute parsing and a
     registry, while the one function already serves an `index.html` script
     and a `main.ts`. A custom element can follow when someone asks for it.
3. **The core entry also exports** what the Angular wrapper and a plain page
   both need: the option types, `DEFAULT_LOADING_WAVE_OPTIONS`,
   `resolveLoadingWaveOptions`, `rippleShader`, the shader types, the
   `WaveEnvironment` type, and `loadingWaveSpinnerOptions(overrides?)` (the
   spinner's ripple, `origin: 'center'` and a 1.2 s sweep, with overrides
   laid over it), so a spinner shown before Angular looks like
   `<ws-loading-wave-spinner>`.
4. **The Angular wrapper stays as it is to its users** and imports the core
   only by its entry name, `@wolsok/loading-wave/core`. The primary entry
   keeps exporting everything it exports today (the core's names re-exported
   from the core entry), so no import of an app changes: a minor release.
   The directive starts its wave with `startLoadingWave` on the first
   `wsLoadingWave = true` (until then it showed nothing either) and drives
   the handle from then on. `LOADING_WAVE_ENVIRONMENT` (internal, for the
   specs) becomes an optional token handed to the core as `environment`.
5. **No double loading, by construction.** ng-packagr keeps an import of
   another entry by name external, so the primary entry's modules
   (`esm2022/`, the build is `ng-packagr-lite`) hold no core code and import
   `@wolsok/loading-wave/core`; a bundler (esbuild, Vite, webpack) then has
   one module for both uses, and in a Native Federation build the core is a
   shared mapping of its own that the shell's import map lists once. Two
   lint rules keep the sources in that shape (`.oxlintrc.json` overrides):
   - `core/src/**` imports no `@angular/*`, no `@wolsok/*` and nothing of
     `src/angular/` or `shaders/src/`;
   - `src/**` and `shaders/src/**` (specs excepted) import nothing of
     `core/src/` by a relative path.
6. **Layout:** the framework-free sources move from `src/lib/` to
   `core/src/` (entry `core/src/index.ts`, beside `core/ng-package.json`),
   the Angular ones (directive, spinner, the DI part of the options) to
   `src/angular/`, so the two rules above are folder globs. The secondary
   entries take Angular's standard layout because ng-packagr compiles an
   entry only from the files below its entry file, and Nx's
   `enforce-module-boundaries` accepts an import of the own package's
   secondary entry by name only where an `ng-package.json` sits above that
   entry's files. For the same reason the five built-in shaders move with
   their entry to `shaders/src/` (entry `shaders/src/index.ts`) and take
   their type from `@wolsok/loading-wave/core`; `rippleShader`, the
   default, stays in the core. `loading-wave-options.ts` splits into `core/src/loading-wave-options.ts`
   (types, defaults, resolving, spinner options) and
   `angular/provide-loading-wave.ts` (`LOADING_WAVE_OPTIONS`,
   `provideLoadingWave`).
7. **Peers:** `@angular/core` and `@angular/common` (`^22.0.0`) are both
   peers, marked optional in `peerDependenciesMeta`, so a page that uses
   only the core installs no Angular.
8. **Handing over to Angular** is the app's: the README shows a `main.ts`
   that starts the wave on a splash element of `index.html`, imports the
   Angular bootstrap dynamically and ends the splash wave
   (`setLoading(false)`, then `dispose()`) once the app is up, so the
   bundler puts the core into the start chunk and the Angular chunk reuses
   it. Loading the core from a CDN and the Angular wrapper from the app's
   bundle would load it twice; the README says to take both from the app's
   bundle.

## Non-goals

- A custom element (decision 2).
- Using the pre-Angular wave in one of the workspace's apps (the shell's
  `main.ts` sets up the import map first and cannot import a shared package
  before it). The playground page stays as it is.
- Any change to how the wave looks or behaves.

## Acceptance

1. `@wolsok/loading-wave/core` shows the wave in a page without Angular: a
   plain HTML page gets the canvas behind its element when it imports a
   single file bundled from the built package's `./core` export (esbuild,
   as the README says) through an import map; that file imports
   nothing, and the browser loads no
   `@angular/*` module (checked by hand on the built package, noted in the
   PR). The core's specs cover `startLoadingWave` and its handle in jsdom.
2. The Angular wrapper keeps working: every existing spec of the directive,
   the spinner and the options passes, the primary entry exports the same
   names as before, and the apps using it (`angular-examples`, `portfolio`,
   `rollapolla-analog`) build and test green.
3. No double loading: in the built package the primary bundle imports
   `@wolsok/loading-wave/core` and holds none of its code, and the core
   bundle imports nothing (checked on the build, noted in the PR); the lint
   rules of decision 5 fail on a relative import of the core from the
   wrapper and on an Angular import in the core.
4. README (section "Without Angular"), package description and keywords,
   the portfolio's package entry and the CLAUDE.md line on the spinner
   name the core.

## Open questions

None left for the build; version and package layout are decided above
(minor release through the `feat` commit, secondary entry).
