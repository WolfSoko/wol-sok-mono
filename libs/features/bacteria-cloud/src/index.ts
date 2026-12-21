/**
 * The game's cloud client (#3218), imported as `@wolsok/feat-bacteria-cloud`
 * by the game and the admin area: the ports the game stores, meets and ranks
 * through, the project they share (`GameCloud`) and the helpers both write
 * commands with. It loads no Firebase SDK by itself: the project's wiring
 * (`provideGameCloud`) is the `/provide` entry, and the start and the public
 * replay viewer take their narrow entries (`/start`, `/public-replays`).
 */
export { commandEnvelope } from './lib/command-envelope';
export { DeviceStorage } from './lib/device-storage';
export type {
  FirebaseConnection,
  RemoteConfigConnection,
} from './lib/firebase-connection';
export { GameAccount } from './lib/game-account';
export type {
  DeleteOutcome,
  PlayerProfile,
  PlayerSwitch,
  SignInOutcome,
} from './lib/game-account';
export type { BoardTop, PagedEntry } from './lib/game-boards';
export { GameCloud } from './lib/game-cloud';
export type { GameCloudOptions } from './lib/game-cloud';
export { gameFirebaseApp } from './lib/game-firebase-app';
export type { PlayerBan, PlayerNotice } from './lib/game-moderation';
export type {
  GamePlayGames,
  PlayGamesAnswer,
  PlayGamesToken,
} from './lib/game-play-games';
export type { RelayServer } from './lib/game-relay';
export { GameReplays } from './lib/game-replays';
export { CODE_LENGTH, normalizeRoomCode } from './lib/game-rooms';
export type { OpenRoom } from './lib/game-rooms';
export type { GameSocial, PresenceState, Waiting } from './lib/game-social';
export { GameStorage } from './lib/game-storage';
export { GameToggles } from './lib/game-toggles';
export { isOwnerToken } from './lib/owner-token';
export { playerDocument } from './lib/player-document';
export { readToggles } from './lib/remote-config-game-toggles';
export { isCounted, onlineIdOf } from './lib/replay-records';
export type { ReplayListing } from './lib/replay-records';
export { beforeRetry, errorCode } from './lib/retry';
