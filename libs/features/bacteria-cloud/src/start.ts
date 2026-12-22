/**
 * What the game's start takes of the cloud, imported as
 * `@wolsok/feat-bacteria-cloud/start` by the game's `/start` entry and the
 * services it loads (the install offer): the named Firebase app, the
 * connection and the device's storage, nothing that reaches a backend or the
 * engine, so the app's main script stays small and an engine change renames
 * none of its scripts (#3368, #3427). A file the start loads imports the
 * cloud only from here: the main entry re-exports modules with engine code.
 */
export { CloudConnection } from './lib/cloud-connection';
export { DeviceStorage } from './lib/device-storage';
export type { GameCloudOptions } from './lib/game-cloud';
export { gameFirebaseApp } from './lib/game-firebase-app';
