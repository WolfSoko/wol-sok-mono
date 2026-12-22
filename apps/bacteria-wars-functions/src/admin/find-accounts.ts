import {
  type FoundAccount,
  PLAY_GAMES_CLAIM,
  type StoredFoundAccounts,
  storedFoundAccounts,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import { type GuestRecord, lastActiveAt } from './guests';

/** The parts of an Auth user the search reads. */
export interface SearchedAccount extends GuestRecord {
  displayName?: string;
}

/**
 * True for an account that signs in through Play Games alone (#3175): the
 * `playGames` claim and no provider. Google accounts stay out of the
 * search, as their Auth name is usually the person's real one.
 */
function isPlayOnly(user: SearchedAccount): boolean {
  return (
    user.providerData.length === 0 &&
    user.customClaims?.[PLAY_GAMES_CLAIM] === true
  );
}

/** A name as the search compares it: whatever its case or Unicode form. */
const comparable = (name: string) => name.normalize('NFKC').toLowerCase();

/**
 * The Play-only accounts whose Auth name starts with `prefix` (#3394, the
 * admin command `accounts.find`), as the command stores them. Goes through
 * every account, since Auth has no search by name.
 */
export async function findAccounts(
  users: AsyncIterable<SearchedAccount>,
  prefix: string
): Promise<StoredFoundAccounts> {
  const start = comparable(prefix.trim());
  const matches: FoundAccount[] = [];
  for await (const user of users) {
    const name = user.displayName?.trim() ?? '';
    if (name !== '' && isPlayOnly(user) && comparable(name).startsWith(start)) {
      const createdAt = Date.parse(user.metadata.creationTime);
      matches.push({
        uid: user.uid,
        name,
        createdAt: Number.isFinite(createdAt) ? createdAt : null,
        activeAt: lastActiveAt(user),
      });
    }
  }
  return storedFoundAccounts(matches);
}
