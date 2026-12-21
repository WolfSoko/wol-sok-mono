/**
 * What the game's start takes of the cloud, imported as
 * `@wolsok/feat-bacteria-cloud/start` by the game's `/start` entry: the
 * named Firebase app and the connection, nothing that reaches a backend, so
 * the app's main script stays small (#3368, #3427).
 */
export { CloudConnection } from './lib/cloud-connection';
export type { GameCloudOptions } from './lib/game-cloud';
export { gameFirebaseApp } from './lib/game-firebase-app';
