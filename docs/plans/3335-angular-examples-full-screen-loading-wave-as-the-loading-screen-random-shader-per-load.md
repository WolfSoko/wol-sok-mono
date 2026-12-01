# Plan: angular-examples full-screen loading wave as the loading screen, random shader per load

Spec: [docs/specs/3335-…](../specs/3335-angular-examples-full-screen-loading-wave-as-the-loading-screen-random-shader-per-load.md),
issue [#3335](https://github.com/WolfSoko/wol-sok-mono/issues/3335).

## 1. Shader pick

- Files: `apps/angular-examples/src/splash/splash-shader.ts`, `.spec.ts`.
- `SPLASH_SHADERS`: `'rippleShader'` plus the five names of
  `@wolsok/loading-wave/shaders`; `pickSplashShader(random, last)` picks
  uniformly among the variants other than `last`;
  `loadSplashShader(name, importShaders)` gives `rippleShader` at once or
  the named export of the lazily imported entry.
- Tests first: never repeats `last`, covers every variant over the range of
  `random`, an unknown `last` allows all six, the list names every export
  of the shaders entry (the spec imports it, specs are not shipped).
- Commit: `feat(angular-examples): pick a random loading wave shader per load`.

## 2. Splash start and hand-off

- Files: `apps/angular-examples/src/splash/splash.ts`, `.spec.ts`.
- `startSplash(element, deps)`: reads the last variant from storage,
  picks, writes the pick, loads the shader (falls back to `rippleShader`
  on a failed import), starts the wave with the splash options, returns
  `{ end(): Promise<void> }`. `end` adds the fading class, then on
  `transitionend` or a timeout disposes the wave and removes the element;
  under reduced motion at once. `end` before the shader arrived disposes
  the wave as soon as it starts (or never starts it).
- Tests first with an injected wave starter, storage, shader loader,
  reduced-motion query and timer.
- Commit: `feat(angular-examples): full-screen loading wave splash`.

## 3. Wire it into the shell

- Files: `apps/angular-examples/src/index.html`, `main.ts`, `bootstrap.ts`,
  `styles.scss`, new `styles/_app-splash.scss`, removed
  `styles/_app-loading-style.scss`.
- `bootstrap.ts` exports `appStartSettled`; `main.ts` after `initFederation`
  imports `./splash` and `./bootstrap` in parallel and ends the splash on
  `appStartSettled`.
- Check: `nx build angular-examples --configuration production` (runs
  `check-lazy-shaders.mjs`), `nx lint`, `nx lint-templates`, `nx test`.
- Commit: `feat(angular-examples): show the loading wave full screen while the shell starts`.

## 4. E2E

- File: `apps/angular-examples/e2e/splash.spec.ts`.
- Splash covers the viewport while loading (scripts delayed by a route
  handler), is gone after the app rendered, no canvas left; with
  `reducedMotion: 'reduce'` it goes too.
- Commit: `test(angular-examples): e2e for the loading splash`.
