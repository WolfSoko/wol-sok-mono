/**
 * What specs outside the game lib take from it, imported as
 * `@wolsok/feat-lazy-bac-game/testing`: the fake game cloud, the fake
 * Firebase SDK and its Auth users and tokens the admin area's specs run
 * on. Specs only, never a build; export more as a spec needs it.
 */
export { provideFakeGameCloud } from '@wolsok/feat-bacteria-cloud/testing';
export {
  FakeFirebase,
  FakeTimestamp,
  SERVER_TIMESTAMP,
  settleSnapshots,
  timestampAt,
} from '@wolsok/feat-bacteria-cloud/testing';
export type { FakeDoc } from '@wolsok/feat-bacteria-cloud/testing';
export {
  FAKE_AUTH_TIME,
  fakeToken,
  googleUser,
  guestUser,
} from '@wolsok/feat-bacteria-cloud/testing';
export type { FakeUser } from '@wolsok/feat-bacteria-cloud/testing';
export { GAME_TEXTS } from './lib/i18n/i18n.service';
export { gameTextsForSpecs } from './testing/game-texts';
