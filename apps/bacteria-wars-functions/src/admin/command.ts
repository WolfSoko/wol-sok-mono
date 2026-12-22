import {
  type AdminCommand,
  type CommandResult,
  type EntryTarget,
  parseAdminCommand,
  parseBoardId,
  type PlayerTarget,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import type { Firestore } from 'firebase-admin/firestore';
import { runCommandDocument } from '../commands/run-command-document';
import {
  deletePlayerForOwner,
  type PlayerDeletionPorts,
} from '../erasure/delete-account';
import { banPlayer, liftBan } from './bans';
import { findAccounts, type SearchedAccount } from './find-accounts';
import {
  moderateBoards,
  moderateProfile,
  type ModerationChange,
} from './moderation';
import { verifyNow } from '../boards/verify-now';
import type { Realtime } from './realtime';
import { type RemoteToggles, setToggles } from './toggles';
import { recountAccounts, refreshStats } from './stats';
import { backfillMirrors } from '../social/mirror';
import { googleProviderOf } from './tombstones';
import { type AuditedAction, runAudited } from './records';

/** What `adminCommand` needs besides Firestore. */
export interface AdminContext {
  /** Whether the uid is the owner now, read afresh from Auth. */
  isOwner(uid: string): Promise<boolean>;
  realtime: Realtime;
  /** The account's ban tombstone id, null without a Google provider. */
  tombstoneOf(uid: string): Promise<string | null>;
  /** The feature toggles in Remote Config. */
  toggles: RemoteToggles;
  /** The uids of every account Auth holds, for `stats.recount`. */
  accountUids(): Promise<readonly string[]>;
  /** Every account Auth holds, for `accounts.find`. */
  users(): AsyncIterable<SearchedAccount>;
  /** The account, read afresh - null for none; other failures throw. */
  account(uid: string): Promise<Pick<OwnerRecord, 'customClaims'> | null>;
  /** Deletes an account for the command at `runningCommand` (`ErasureContext`). */
  deletion(runningCommand: string): PlayerDeletionPorts;
}

/** An action, and what it writes on its command beside the result. */
interface CommandAction extends AuditedAction {
  answer?: Record<string, unknown>;
}

/** Where a command's document is. */
const pathOf = (commandId: string) => `adminCommands/${commandId}`;

/** The parts of an Auth user the owner check reads. */
export interface OwnerRecord {
  customClaims?: Record<string, unknown>;
  emailVerified: boolean;
  disabled: boolean;
  providerData: readonly { providerId: string }[];
}

/**
 * The owner as the rules' `isAdmin()` sees them (ADR 0011, 0012): the
 * `admin` claim, a verified email and a Google provider, on an account
 * that is not disabled - re-read from Auth, so a revoked claim or a
 * disabled account stops at once rather than when the token ends. (The
 * trigger sees no token, so revoked refresh tokens alone wait for it.)
 */
export function isOwnerRecord(user: OwnerRecord): boolean {
  return (
    user.customClaims?.['admin'] === true &&
    user.emailVerified &&
    !user.disabled &&
    googleProviderOf(user) !== undefined
  );
}

/**
 * Runs `adminCommands/{id}` (ADR 0012) through `runCommandDocument`, which
 * checks that the writer is the command's `uid`, catches and writes the
 * result back. On top of that, in order:
 * 1. checks the owner: the writer is the owner now (`not-admin`);
 * 2. reads the command (`parseAdminCommand`, `malformed` for anything that
 *    is not exactly one) - neither refusal is audited;
 * 3. runs the action once, audited (`runAudited`): a second delivery of
 *    the event neither runs it again nor overwrites the first one's
 *    result.
 * The target as found, with the player's `uid`, goes back on the command
 * with its result, so a command by board entry names its player for the
 * account erasure (`PLAYER_DATA`); so does what `accounts.find` found
 * (`found`), which the audit never keeps.
 * Every type runs: `bans.ts`, `moderation.ts`, `stats.ts`, `toggles.ts`,
 * the boards' `verify-now.ts` and the friend lists' mirror
 * (`social/mirror.ts`, `presence.backfill`), `find-accounts.ts` and the
 * account deletion (`erasure/delete-account.ts`, `player.delete`).
 */
export function runAdminCommand(
  db: Firestore,
  commandId: string,
  data: Record<string, unknown>,
  authId: string | undefined,
  context: AdminContext,
  now: number = Date.now()
): Promise<CommandResult | null> {
  let answer: Record<string, unknown> = {};
  return runCommandDocument(
    db,
    pathOf(commandId),
    data,
    authId,
    (uid) =>
      run(db, commandId, uid, data, context, now, (fields) => {
        answer = fields;
      }),
    () => answer
  );
}

async function run(
  db: Firestore,
  commandId: string,
  uid: string,
  data: Record<string, unknown>,
  context: AdminContext,
  now: number,
  /** Called with what goes back on the command beside its result. */
  onAnswer: (fields: Record<string, unknown>) => void
): Promise<CommandResult | null> {
  if (!(await context.isOwner(uid))) {
    return { ok: false, error: 'not-admin' };
  }
  const command = parseAdminCommand(data);
  if (command === null) {
    return { ok: false, error: 'malformed' };
  }
  return runAudited(
    db,
    commandId,
    {
      by: uid,
      type: command.type,
      target: command.target === null ? null : { ...command.target },
      reason: command.reason,
      source: 'adminCommand',
    },
    async () => {
      const { answer, ...action } = await act(
        db,
        commandId,
        command,
        context,
        now
      );
      onAnswer({
        ...answer,
        // The target as found, once it names its player.
        ...(action.target != null && 'uid' in action.target
          ? { target: action.target }
          : {}),
      });
      return action;
    },
    now
  );
}

async function act(
  db: Firestore,
  commandId: string,
  command: AdminCommand,
  context: AdminContext,
  now: number
): Promise<CommandAction> {
  switch (command.type) {
    case 'stats.refresh':
      return {
        target: null,
        change: {
          before: null,
          after: await refreshStats(db, context.realtime, now),
        },
      };
    case 'stats.recount': {
      const { before, after } = await recountAccounts(db, () =>
        context.accountUids()
      );
      return { target: null, change: { before, after } };
    }
    case 'presence.backfill':
      return {
        target: null,
        change: {
          before: null,
          after: await backfillMirrors(db, context.realtime),
        },
      };
  }
  if (command.type === 'accounts.find') {
    const found = await findAccounts(context.users(), command.args.prefix);
    return {
      target: null,
      change: { before: null, after: { total: found.total } },
      answer: { found },
    };
  }
  if (command.type === 'toggles.set') {
    return {
      target: null,
      change: await setToggles(context.toggles, command.args.values),
    };
  }
  const uid = await targetUid(db, command.target);
  const target = { ...command.target, ...(uid === null ? {} : { uid }) };
  if (uid === null) {
    return { target, change: 'not-found' };
  }
  const done = (change: ModerationChange | string) => ({ target, change });
  switch (command.type) {
    case 'profile.reset':
    case 'profile.removeImage':
      return done(
        await moderateProfile(
          db,
          uid,
          command.type === 'profile.reset' ? 'reset' : 'removeImage',
          commandId,
          now
        )
      );
    case 'board.hideEntry':
    case 'board.hidePlayer':
    case 'board.restore': {
      const hide = command.type !== 'board.restore';
      return done(
        await moderateBoards(
          db,
          uid,
          command.type === 'board.hidePlayer' || 'uid' in command.target
            ? 'all'
            : command.target,
          { hide, bar: hide && command.args.bar === true },
          commandId,
          now
        )
      );
    }
    case 'board.verify': {
      const board = parseBoardId(command.target.boardId);
      // The parser lets only daily and endless boards through.
      if (board?.kind !== 'daily' && board?.kind !== 'endless') {
        return done('malformed');
      }
      const result = await verifyNow(
        db,
        uid,
        board.kind === 'daily' ? board : { kind: 'endless' },
        now
      );
      return done(
        typeof result === 'string' ? result : { before: null, after: result }
      );
    }
    case 'player.delete':
      return done(await deletePlayer(commandId, uid, context));
    case 'player.unban':
      return done(
        await liftBan(db, context.realtime, uid, commandId, now, {
          tombstone: await context.tombstoneOf(uid),
        })
      );
    case 'player.ban': {
      const { until, reason } = command.args;
      if (until !== null && until <= now) {
        return done('ended');
      }
      return done(
        await banPlayer(
          db,
          context.realtime,
          uid,
          until,
          reason,
          commandId,
          now,
          { tombstone: await context.tombstoneOf(uid) }
        )
      );
    }
  }
}

/**
 * Deletes a player's account for the owner (#3394) - refused for one Auth
 * does not hold (`not-found`) and for an admin's (`is-admin`). The audit
 * keeps the uid and the reason, never a name.
 */
async function deletePlayer(
  commandId: string,
  uid: string,
  context: AdminContext
): Promise<ModerationChange | string> {
  const account = await context.account(uid);
  if (account === null) {
    return 'not-found';
  }
  if (account.customClaims?.['admin'] === true) {
    return 'is-admin';
  }
  await deletePlayerForOwner(context.deletion(pathOf(commandId)), uid);
  return { before: null, after: null };
}

/**
 * The player a target names: its uid, or the player behind a board entry,
 * found through `boardMembers` (`entryIds.<kind>`) - null when nobody
 * holds that entry.
 */
async function targetUid(
  db: Firestore,
  target: PlayerTarget | EntryTarget
): Promise<string | null> {
  if ('uid' in target) {
    return target.uid;
  }
  // The parser let only a real board id through.
  const board = parseBoardId(target.boardId);
  if (board === null) {
    return null;
  }
  const member = await db
    .collection('boardMembers')
    .where(`entryIds.${board.kind}`, '==', target.entryId)
    .limit(1)
    .get();
  return member.docs[0]?.id ?? null;
}
