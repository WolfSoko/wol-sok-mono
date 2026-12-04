/** The replays' triggers: submissions, commands, clean-up and ranking. */
import {
  onDocumentCreated,
  onDocumentDeleted,
  onDocumentWritten,
} from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions/logger';
import { rankDaily } from '../boards/rank-daily';
import { rankEndless, trackDeclaredMatch } from '../boards/rank-endless';
import { rankOnline } from '../boards/rank-online';
import { withSentry } from '../error-reports';
import { acceptSubmission, giveUpSubmission } from '../replays/accept';
import { deleteReplayChildren } from '../replays/cleanup';
import { runReplayCommand } from '../replays/command';
import {
  accountInfo,
  BAN_TOMBSTONE_KEY,
  checkLink,
  db,
  givesUp,
  isOwner,
} from '../runtime';
import { commandTrigger } from './command-trigger';

/** When an account was made - the online board's new-account cap. */
const accountCreatedAt = async (uid: string) =>
  (await accountInfo(uid)).createdAt;

/**
 * `replaySubmissions/{id}` into `replays/{id}` - see `acceptSubmission`.
 * Retried for an hour (`RETRY_FOR_MS`); then it gives up
 * (`giveUpSubmission`), which voids a ranked attempt rather than let a
 * failure of ours cost it. Each try runs at its own time: the limits count
 * by the hour they are in, and a ranked deadline by the submission's
 * `createdAt`.
 */
export const acceptReplay = onDocumentCreated(
  {
    document: 'replaySubmissions/{id}',
    memory: '256MiB',
    cpu: 'gcf_gen1',
    retry: true,
    secrets: [BAN_TOMBSTONE_KEY],
  },
  withSentry(async (event) => {
    const data = event.data?.data();
    if (data === undefined) {
      return;
    }
    const id = event.params.id;
    const now = Date.now();
    if (givesUp('acceptReplay', id, event.time, now)) {
      await giveUpSubmission(db(), id, data, now);
      return;
    }
    if (typeof data['uid'] === 'string') {
      await checkLink(data['uid'], now);
    }
    await acceptSubmission(db(), id, data, now);
  })
);

/** A player's or the owner's command on a replay - see `runReplayCommand`. */
export const replayCommand = commandTrigger(
  // Up to the trigger's limit, on a whole vCPU and one command at a time:
  // `feature` may re-run up to six minutes of match first, which holds the
  // event loop.
  {
    document: 'replayCommands/{id}',
    memory: '512MiB',
    cpu: 1,
    concurrency: 1,
    timeoutSeconds: 540,
  },
  { label: 'Replay command' },
  (id, data, writer) => runReplayCommand(db(), id, data, writer, { isOwner })
);

/** An expired or deleted replay takes its blob and reports along. */
export const cleanReplay = onDocumentDeleted(
  { document: 'replays/{id}', memory: '256MiB', cpu: 'gcf_gen1' },
  withSentry((event) => deleteReplayChildren(db(), event.params.id))
);

/**
 * The online board, once an online match turns `agreed`, and the daily and
 * endless boards, when a replay of a declared attempt comes (ADR 0012).
 * Retried for an hour (`RETRY_FOR_MS`). A delivery reads the replay as it
 * stands and leaves one that is gone or already answered (`rankedReason`,
 * which `rankOnline` writes with its marker, and the declared boards too);
 * each checks that again in its transaction. They decide at the event's
 * time: caps, the room's clock, a declaration's deadline and when a ban
 * ends. The ban documents are read at the delivery, so a ban placed after
 * the event still applies.
 */
export const rankReplay = onDocumentWritten(
  { document: 'replays/{id}', memory: '256MiB', cpu: 'gcf_gen1', retry: true },
  withSentry(async (event) => {
    const id = event.params.id;
    const at = Date.parse(event.time);
    if (givesUp('rankReplay', id, event.time, Date.now())) {
      return;
    }
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    const kind =
      after?.['kind'] === 'online' &&
      after['state'] === 'agreed' &&
      before?.['state'] !== 'agreed'
        ? 'online'
        : before === undefined &&
            (after?.['kind'] === 'daily' || after?.['kind'] === 'endless') &&
            after['attempt'] !== undefined
          ? (after['kind'] as 'daily' | 'endless')
          : null;
    if (kind === null) {
      return;
    }
    // The event's snapshot never shows what an earlier delivery wrote.
    const stored = await db().doc(`replays/${id}`).get();
    const replay = stored.data();
    if (replay === undefined || replay['rankedReason'] !== undefined) {
      logger.info('Replay gone or ranked already', { id, kind });
      return;
    }
    if (kind === 'online') {
      const reason = await rankOnline(db(), id, accountCreatedAt, at);
      logger.info('Online match ranked', { id, reason });
    } else if (kind === 'daily') {
      const reason = await rankDaily(db(), id, replay, at);
      logger.info('Daily attempt ranked', { id, reason });
    } else {
      const reason = await rankEndless(db(), id, replay, at);
      logger.info('Endless match ranked', { id, reason });
    }
  })
);

/** A declared endless match joins its run at once (ADR 0012). */
export const declaredMatch = onDocumentCreated(
  {
    document: 'players/{uid}/attempts/{attemptId}',
    memory: '256MiB',
    cpu: 'gcf_gen1',
  },
  withSentry(async (event) => {
    await trackDeclaredMatch(
      db(),
      event.params.uid,
      event.params.attemptId,
      Date.now()
    );
  })
);
