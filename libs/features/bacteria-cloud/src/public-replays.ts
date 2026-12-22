/**
 * The public replay reader, imported as
 * `@wolsok/feat-bacteria-cloud/public-replays` by the game's watch entry
 * (ADR 0011): it reads a public replay without the backends or Firebase.
 */
export { loadPublicReplay } from './lib/public-replays';
export type { PublicReplayAnswer } from './lib/public-replays';
