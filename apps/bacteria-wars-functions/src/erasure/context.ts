import type { Firestore } from 'firebase-admin/firestore';
import type { Realtime } from '../admin/realtime';

/** The stores a player's data lives in. */
export interface Stores {
  db: Firestore;
  realtime: Realtime;
}

/** What an erasure goes by (`erasePart`, `erasePlayer`). */
export interface ErasureContext extends Stores {
  now: number;
  /**
   * The account's ban tombstone id, null without a Google provider -
   * always null for a guest. Only the `account` part reads it.
   */
  tombstone: string | null;
  /**
   * The tombstone id of a Play Games player linked to the account
   * (`playGamesTombstoneId` with the server key) - absent where no Play
   * Games player can follow, as for `erasePlayer`'s guests. Only the
   * `account` part reads it.
   */
  playGamesTombstoneOf?: (playerId: string) => string;
  /**
   * Leaves the ban (`bans/{uid}` and its mirror), `moderation/{uid}` and
   * `boardMembers/{uid}` in place, its tombstones written all the same and
   * noted there - for
   * the account deletions (`delete-account.ts`), which delete the Auth account
   * after the erasure and lift the ban only once that succeeded, so an account that stays
   * stays banned, its unban takes every tombstone back, and a failed
   * later erasure leaves `boardMembers` for `accountSweep` to find.
   */
  keepBans?: boolean;
  /**
   * The document of the command that runs this erasure, if the erasure
   * would delete it (`player.delete`, #3394): it stays, since it carries the
   * result back, and goes with its TTL.
   */
  runningCommand?: string;
  /**
   * Told instead of lowering `stats/accounts`, when the caller sums the
   * accounts it erased and lowers the count once (`guestCleanup`).
   */
  uncounted?: () => void;
}
