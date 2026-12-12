import { hasOnlyCommandKeys } from './command-documents';
import { isObject } from '../is-object';

/**
 * The player's own account deletion (#3303): the game writes a command
 * document with nothing but its envelope, and a trigger erases the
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
 * Whether a stored document is an account deletion: its envelope and
 * result, no field of a command of its own. The writer is the runner's to
 * check.
 */
export function isAccountDeletion(value: unknown): boolean {
  return isObject(value) && hasOnlyCommandKeys(value, []);
}
