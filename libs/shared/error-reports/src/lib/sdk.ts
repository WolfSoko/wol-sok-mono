/**
 * The two calls the apps make of the SDK, loaded by `import()` in
 * `error-reports.ts`: through this module the bundler keeps only what they
 * need, not the whole package (tracing, Replay and the rest).
 *
 * `releaseName` comes along so only this lazy chunk, which only a
 * production start loads, imports the version (#3380): bundled into it in
 * the game, through the shared bundle of `@wolsok/utils-version` in a
 * federated app. No script the start loads holds it.
 */
export { captureException, init } from '@sentry/angular';
export { releaseName } from '@wolsok/utils-version';
