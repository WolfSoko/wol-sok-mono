import { isUid } from '../admin-commands';
import { isObject } from '../../is-object';

/**
 * What the admin command `accounts.find` (#3394) found: the function writes
 * it as `found` on the command, the admin area reads it with
 * {@link parseFoundAccounts}. It goes with the command after a day, or with
 * the erasure of an account it names (`uids`). Pure.
 */

/** One account: its uid and the name Firebase Auth holds of it. */
export interface FoundAccount {
  uid: string;
  name: string;
  /** When it was made and last used, in ms - null when Auth does not say. */
  createdAt: number | null;
  activeAt: number | null;
}

export interface FoundAccounts {
  /** The first accounts by name, {@link FOUND_ACCOUNTS_MAX} at most. */
  accounts: FoundAccount[];
  /** How many there are in all. */
  total: number;
}

/** {@link FoundAccounts} as stored: `uids` is what the erasure asks for. */
export interface StoredFoundAccounts extends FoundAccounts {
  uids: string[];
}

/** The most accounts one search names. */
export const FOUND_ACCOUNTS_MAX = 50;

/** What a search stores of the accounts that match, sorted by name. */
export function storedFoundAccounts(
  matches: readonly FoundAccount[]
): StoredFoundAccounts {
  const accounts = [...matches]
    .sort((a, b) => a.name.localeCompare(b.name) || (a.uid < b.uid ? -1 : 1))
    .slice(0, FOUND_ACCOUNTS_MAX)
    .map(({ uid, name, createdAt, activeAt }) => ({
      uid,
      name,
      createdAt,
      activeAt,
    }));
  return {
    accounts,
    uids: accounts.map(({ uid }) => uid),
    total: matches.length,
  };
}

/** A command's stored `found` - null for none or one it cannot read. */
export function parseFoundAccounts(value: unknown): FoundAccounts | null {
  if (!isObject(value)) {
    return null;
  }
  const { accounts, total } = value;
  if (!Array.isArray(accounts) || !Number.isSafeInteger(total)) {
    return null;
  }
  return {
    accounts: accounts.flatMap((account: unknown) =>
      isObject(account) &&
      isUid(account['uid']) &&
      typeof account['name'] === 'string'
        ? [
            {
              uid: account['uid'],
              name: account['name'],
              createdAt: millisOrNull(account['createdAt']),
              activeAt: millisOrNull(account['activeAt']),
            },
          ]
        : []
    ),
    total: total as number,
  };
}

function millisOrNull(value: unknown): number | null {
  return Number.isSafeInteger(value) ? (value as number) : null;
}
