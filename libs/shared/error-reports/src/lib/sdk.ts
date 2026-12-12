/**
 * The two calls the apps make of the SDK, loaded by `import()` in
 * `error-reports.ts`: through this module the bundler keeps only what they
 * need, not the whole package (tracing, Replay and the rest).
 *
 * `releaseName` comes along so the version lands in this lazy chunk, which
 * only a production start loads, and in no script the start loads (#3380).
 */
export { captureException, init } from '@sentry/angular';
export { releaseName } from '@wolsok/utils-version';
