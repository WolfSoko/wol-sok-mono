/**
 * What the game's app needs before its first route loads, imported as
 * `@wolsok/feat-lazy-bac-game/start` by its app config, the update offer
 * and the statistics (#3368): the support options, the texts, the language,
 * the match in progress and the named Firebase app. Never the game's
 * routes, its stage or the cloud's backends, so the app's main script stays
 * small and the game with Firebase loads behind its lazy route.
 */
export { provideGameSupport } from './lib/support/provide-game-support';
export type { GameSupportOptions } from './lib/support/game-support';
export { provideGameTexts } from './lib/i18n/provide-game-texts';
export { I18nService } from './lib/i18n/i18n.service';
export { PlayInProgress } from './lib/play-in-progress';
export { gameFirebaseApp } from '@wolsok/feat-bacteria-cloud/start';
export type { GameCloudOptions } from '@wolsok/feat-bacteria-cloud/start';
// Nothing at start uses it: exported so esbuild places it in a start chunk
// rather than the cloud's, whose engine imports would rename the Firebase
// SDK's chunk on every engine change (#3427).
export { CloudConnection } from '@wolsok/feat-bacteria-cloud/start';
