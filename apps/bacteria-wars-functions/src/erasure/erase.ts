import { deleteAccount } from '../admin/accounts';
import { forgetPlayerReplays } from '../replays/forget';
import { settleAll } from '../settle';
import { deletePlayerSocial } from '../social/delete-player';
import type { ErasureContext } from './context';
import { ERASURE_PARTS, type ErasurePart } from './player-data';

/**
 * Erases one part of a deleted account's data (ADR 0011, 0012, owner's
 * decision of 2026-10-26), as `PLAYER_DATA` assigns it: `account` (boards,
 * bans, audit, count), `replays` (replays kept anonymised, pending
 * submissions and commands) and `social` (profile, progress, friends,
 * queue, rooms, invites, presence). Idempotent; throws when a step fails,
 * after the others ran. What it went through, for the log.
 */
export async function erasePart(
  part: ErasurePart,
  ctx: ErasureContext,
  uid: string
): Promise<Record<string, number>> {
  switch (part) {
    case 'account':
      return { deleted: await deleteAccount(ctx, uid) };
    case 'replays':
      return forgetPlayerReplays(ctx, uid);
    case 'social':
      return deletePlayerSocial(ctx, uid);
  }
}

/**
 * Every part of a deleted account's erasure in one call - for
 * `deleteOwnAccount`, the owner's `player.delete`, `guestCleanup` and
 * `accountSweep` (#3303, #3394). The parts
 * but `account` run at once, then `account`, only once they all went: its
 * `boardMembers/{uid}` is how `accountSweep` finds an account deleted
 * outside the game, so it stays for the next run while anything else of
 * the account does. The first failure is thrown.
 */
export async function erasePlayer(
  ctx: ErasureContext,
  uid: string
): Promise<void> {
  await settleAll(
    ERASURE_PARTS.filter((part) => part !== 'account').map((part) =>
      erasePart(part, ctx, uid)
    )
  );
  await erasePart('account', ctx, uid);
}
