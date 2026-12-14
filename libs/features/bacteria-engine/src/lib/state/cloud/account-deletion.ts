import { hasOnlyCommandKeys } from './command-documents';
import { isObject } from '../is-object';

/**
 * The player's own account deletion (#3303): the game writes a command
 * document with its envelope and the device's time of asking, and a
 * trigger erases the
 * player's data and then deletes the Auth account, writing `result` back
 * before the game signs out. Shared by the game and the functions. Pure.
 */

/** The command collection the game writes a deletion into. */
export const ACCOUNT_DELETIONS = 'accountDeletions';

/**
 * How long the deletion's trigger may run, in seconds: the erasure of a
 * long-played account fits well within it. The game waits for the answer
 * at least as long, so it never tells a deletion failed that still runs.
 */
export const ACCOUNT_DELETION_TIMEOUT_S = 300;

/**
 * How far the device's time of asking (`requestedAt`) may lie from the
 * server's when the command arrives: the rules refuse it outside, so a
 * deletion held offline longer never runs unseen later. The game waits for
 * its write as long and then tells the player nothing was deleted.
 */
export const ACCOUNT_DELETION_WINDOW_MS = 5 * 60_000;

/** The field with the device's time of asking, in ms. */
export const ACCOUNT_DELETION_REQUESTED_AT = 'requestedAt';

/**
 * Whether a stored document is an account deletion: its envelope, its
 * time of asking and its result, nothing else. The writer is the runner's
 * to check, the time the rules'.
 */
export function isAccountDeletion(value: unknown): boolean {
  return (
    isObject(value) &&
    typeof value[ACCOUNT_DELETION_REQUESTED_AT] === 'number' &&
    hasOnlyCommandKeys(value, [ACCOUNT_DELETION_REQUESTED_AT])
  );
}
