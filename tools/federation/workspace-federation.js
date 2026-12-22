const {
  withNativeFederation,
  fromPackageJson,
} = require('@angular-architects/native-federation/config');

/**
 * rxjs files that a shared bundle imports by deep path: `@angular/fire` 22
 * builds its microtask scheduler from `rxjs/internal/scheduler/AsapAction`
 * and `AsapScheduler` (#3431). rxjs exports them only through its wildcard
 * `./internal/*`, from which Native Federation builds no bundle by itself,
 * while esbuild keeps every subpath of the shared `rxjs` external: without
 * these entries the import map cannot resolve them and every app loading
 * `@angular/fire` fails at runtime.
 */
const RXJS_INTERNALS_OF_SHARED_BUNDLES = [
  'rxjs/internal/scheduler/AsapAction',
  'rxjs/internal/scheduler/AsapScheduler',
];

/**
 * Shares each rxjs internal on the terms of the `rxjs` entry itself, whose
 * `requiredVersion` `fromPackageJson` has resolved: a raw `shared` entry
 * would keep `'auto'` as a literal range. `includeSecondaries: { keepAll:
 * true }` keeps them through `ignoreUnusedDeps`, which drops a shared entry
 * that only a shared bundle imports; it keeps them only where the app uses
 * rxjs.
 */
function shareRxjsInternals(rxjs) {
  const { singleton, strictVersion, requiredVersion } = rxjs;
  return Object.fromEntries(
    RXJS_INTERNALS_OF_SHARED_BUNDLES.map((name) => [
      name,
      {
        singleton,
        strictVersion,
        requiredVersion,
        includeSecondaries: { keepAll: true },
      },
    ])
  );
}

/**
 * Shared Native Federation setup for the shell and all remotes.
 *
 * Keeping this in one place stops the four configs from drifting apart - a
 * package that has to be skipped in one of them has to be skipped in all of
 * them, otherwise the shell and a remote disagree about the import map.
 */
function workspaceFederation(config) {
  // fromPackageJson() returns a plain config object; the array form of its
  // `Config` type is only produced by share().
  const packageShared = fromPackageJson({
    singleton: true,
    strictVersion: true,
    requiredVersion: 'auto',
  })
    // `ignoreUnusedDeps` prunes the import map down to what the *exposed*
    // module imports, but esbuild keeps every subpath of an external
    // package external. The remotes only reach
    // '@angular/platform-browser/animations' from their standalone
    // bootstrap, so the secondary was pruned while its import survived and
    // a remote served on its own port failed to bootstrap. Keeping the
    // secondaries of @angular/platform-browser restores it.
    // The same holds for a secondary only a shared bundle imports: the
    // '@angular/platform-browser/animations' bundle imports
    // '@angular/animations/browser', which the remote's own code never
    // imports, so in a remote that shares '@angular/animations'
    // (shader-examples-remote, for its animation triggers) it was pruned
    // too (#3287). Where an app does not use a package at all, keepAll
    // adds none of its secondaries.
    .patch(['@angular/platform-browser', '@angular/animations'], {
      includeSecondaries: { keepAll: true },
    })
    .get();

  return withNativeFederation({
    ...config,

    // Native federation infers the platform of *every* shared bundle from the
    // shared dependency names: a single `@angular/ssr` or
    // `@angular/platform-server` entry flips the default to 'node'. Both are
    // root dependencies here (for pacetrainer and rollapolla-analog, neither of
    // which is federated), so without this the shared packages would be bundled
    // with esbuild's Node export conditions - firebase/firestore then resolves
    // to its Node build and imports the builtin `util`, which an import map
    // cannot provide. None of the federated apps is server-rendered.
    platform: config.platform ?? 'browser',

    shared: {
      // oxlint-disable-next-line typescript/no-misused-spread
      ...packageShared,
      // p5 keeps global state per instance and breaks when two sketches share
      // one copy, so every federated app brings its own - the same exception
      // the webpack module federation config carried.
      p5: { singleton: false, strictVersion: false, requiredVersion: false },
      ...shareRxjsInternals(packageShared.rxjs),
      ...config.shared,
    },

    // No `@firebase/*` entry here or in `shared`: the `firebase/*` bundles
    // keep their common code (`@firebase/app`, `/util`, `/installations`, ...)
    // in internal `@nf-internal/chunk-*` files that only they import, so a
    // `chunk-*` holding it is part of the shared bundles, not a duplicate
    // (#3063). Nothing outside those bundles imports `@firebase/*` by name,
    // so neither sharing nor skipping it would change the output.
    skip: [
      'rxjs/ajax',
      'rxjs/fetch',
      'rxjs/testing',
      'rxjs/webSocket',
      // lodash ships CommonJS only. Shared through the import map its named
      // exports are not visible to the importer ("does not provide an export
      // named 'isEqual'"), so let the bundler handle the interop instead.
      'lodash',
      // brace is CommonJS and its modes and themes are loaded through deep
      // subpaths ('brace/theme/monokai'), which the import map does not carry.
      'brace',
      // gpu.js resolves to its Node entry when shared, which drags in the
      // native `gl` addon and Node builtins. Bundled normally it picks up the
      // `browser` field (dist/gpu-browser.js) instead.
      'gpu.js',
      // Sentry is started by an app's own bootstrap only - the shell
      // (angular-examples) and the game on its own site, each with its own
      // project - never by an exposed module, so each bundles its own copy.
      // Shared, a remote that imports it only from its standalone bootstrap
      // would lose it from the import map to `ignoreUnusedDeps` while its
      // import stayed external.
      '@sentry/angular',
      // The options and handler both apps start it with: skipped with the
      // SDK, so each app keeps its own started SDK.
      '@wolsok/shared-error-reports',
      // Analytics is started by an app's own config only (the game's own
      // app, with the player's consent), never by an exposed module, so each
      // app bundles its own copy.
      '@wolsok/shared-analytics',
      '@wolsok/shared-analytics/testing',
      // Among the federated apps only the shell's own SeoService sets page
      // tags, never an exposed module (portfolio, RollaPolla and the game,
      // which use them too, are no federated apps), so the shell bundles its
      // copy.
      '@wolsok/shared-page-tags',
      // Each remote owns its feature library and nothing else imports it.
      // Shared, it lands in the shell's import map too, and the shell's copy
      // wins: a release that only redeploys the remote keeps showing the copy
      // from the shell's last build. Skipped, the remote bundles its own.
      '@wolsok/feat-fourier-analysis',
      // The game's libraries below belong to bacteria-game-remote, a plain
      // Angular app since #3368: no federated app imports them any more, and
      // skipped they stay out of every import map.
      '@wolsok/feat-lazy-bac-game',
      // The admin area and the narrow entry it takes from the game belong
      // to it too, as does the narrow entry of the public replay viewer
      // (`/watch`).
      '@wolsok/feat-lazy-bac-game/admin-kit',
      '@wolsok/feat-lazy-bac-game/watch',
      '@wolsok/feat-lazy-bac-game/testing',
      '@wolsok/feat-lazy-bac-wars-admin',
      // The game's engine is the game's too: shared, the shell's copy would
      // win the same way.
      '@wolsok/feat-shared-bacteria-engine',
      '@wolsok/feat-shared-bacteria-engine/cloud',
      '@wolsok/feat-shared-bacteria-engine/gpu',
      '@wolsok/feat-shared-bacteria-engine/guards',
      '@wolsok/feat-shared-bacteria-engine/site',
      '@wolsok/feat-shared-bacteria-engine/texts',
      '@wolsok/feat-shared-bacteria-engine/balance',
      '@wolsok/feat-shared-bacteria-engine/testing',
      // The language helpers the engine, the game and the admin take: no
      // federated app imports them; skipped, so the game's helpers never
      // enter the shell's import map.
      '@wolsok/utils-i18n',
      // So are its painters and GPU simulation.
      '@wolsok/feat-bacteria-rendering',
      // And its sound.
      '@wolsok/feat-bacteria-sound',
      // And its pictures (the achievements' icons).
      '@wolsok/feat-shared-bacteria-art',
      // And its cloud client (the ports and Firebase adapters, #3218).
      '@wolsok/feat-bacteria-cloud',
      '@wolsok/feat-bacteria-cloud/provide',
      '@wolsok/feat-bacteria-cloud/public-replays',
      '@wolsok/feat-bacteria-cloud/start',
      '@wolsok/feat-bacteria-cloud/testing',
      // And the language and the avatar it shares with the admin (#3218).
      '@wolsok/feat-bacteria-game-kit',
      '@wolsok/feat-bacteria-game-kit/language',
      '@wolsok/feat-shader-examples',
      ...(config.skip ?? []),
    ],

    features: {
      // Only share packages that are actually imported at runtime.
      ignoreUnusedDeps: true,
      ...config.features,
    },
  });
}

module.exports = { workspaceFederation };
