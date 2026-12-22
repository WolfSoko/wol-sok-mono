/**
 * What specs take from the cloud client, imported as
 * `@wolsok/feat-bacteria-cloud/testing`: the fake Firebase SDK with its Auth
 * users and Realtime Database, and the fakes of the cloud's ports. Specs
 * only, never a build; export more as a spec needs it.
 */
export {
  FAKE_AUTH_TIME,
  fakeToken,
  googleUser,
  guestUser,
} from './testing/fake-firebase-auth';
export type { FakeUser } from './testing/fake-firebase-auth';
export {
  FakeFirebase,
  FakeTimestamp,
  SERVER_TIMESTAMP,
  settleSnapshots,
  timestampAt,
} from './testing/fake-firebase-sdk';
export type { FakeDoc } from './testing/fake-firebase-sdk';
export { FakeGameAccount } from './testing/fake-game-account';
export { FakeGameBoards, topRowsOf } from './testing/fake-game-boards';
export { provideFakeGameCloud } from './testing/fake-game-cloud';
export { FakeGameModeration } from './testing/fake-game-moderation';
export { FakeGameRanked } from './testing/fake-game-ranked';
export { FakeGameReplays } from './testing/fake-game-replays';
export { FakeGameRooms } from './testing/fake-game-rooms';
export { FakeGamePresence, FakeGameSocial } from './testing/fake-game-social';
export { LateGameStorage } from './testing/late-game-storage';
