/** The boards' triggers: progress, top documents, profiles and the hour. */
import { logger } from 'firebase-functions/logger';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { runHourly } from '../boards/hourly';
import { boardProfileChanged as relabelEntries } from '../boards/profile-changed';
import {
  PROGRESS_KEY,
  rankProgress as countProgress,
} from '../boards/rank-progress';
import { rebuildTop as rebuildTopOf } from '../boards/rebuild-top';
import { HOURLY_ON } from '../config';
import { withSentry } from '../error-reports';
import { publicProfileChanged } from '../gallery/publish';
import {
  accountInfo,
  BAN_TOMBSTONE_KEY,
  checkLink,
  db,
  realtime,
} from '../runtime';

/**
 * The XP board, from the player's stored progress (ADR 0012), after the
 * one-time tombstone check of a Google link.
 */
export const rankProgress = onDocumentWritten(
  {
    document: 'players/{uid}/storage/{key}',
    memory: '256MiB',
    cpu: 'gcf_gen1',
    secrets: [BAN_TOMBSTONE_KEY],
  },
  withSentry(async (event) => {
    // Settings and other keys share the collection; only progress counts.
    const after = event.data?.after;
    if (event.params.key !== PROGRESS_KEY || after?.exists !== true) {
      return;
    }
    const createdAt = after.createTime?.toMillis() ?? Date.now();
    await checkLink(event.params.uid, Date.now());
    await countProgress(db(), event.params.uid, after.data() ?? {}, createdAt);
  })
);

/** A board's top document, one rebuild at a time. */
export const rebuildTop = onDocumentWritten(
  {
    document: 'boards/{boardId}/entries/{entryId}',
    memory: '256MiB',
    cpu: 'gcf_gen1',
    maxInstances: 1,
    concurrency: 1,
    // One instance takes one event: one that finds it busy is turned away,
    // and the retry delivers it. Safe, as a rebuild reads the board afresh,
    // and kept up as long as it takes: a dropped event could leave a hidden
    // entry in the top document of a board nothing writes to any more.
    retry: true,
  },
  withSentry(async (event) => {
    await rebuildTopOf(
      db(),
      event.params.boardId,
      event.params.entryId,
      event.data?.after.data(),
      event.data?.before.data()
    );
  })
);

/**
 * A player's entries and public replays follow their name, opt-ins and
 * preset - also when the profile is made or deleted (a deleted one shows
 * no name any more).
 */
export const boardProfileChanged = onDocumentWritten(
  { document: 'profiles/{uid}', memory: '256MiB', cpu: 'gcf_gen1' },
  withSentry(async (event) => {
    const { uid } = event.params;
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    await Promise.all([
      relabelEntries(db(), uid, before, after),
      publicProfileChanged(db(), uid, before, after, Date.parse(event.time)),
    ]);
  })
);

/**
 * Every hour at minute 17 (UTC): cleans up ended bans, closes unreported
 * online matches and yesterday's daily board, checks daily entries for 25
 * minutes at most, then writes the statistics snapshot (ADR 0012). Off
 * with `HOURLY_ON`.
 */
export const hourly = HOURLY_ON
  ? onSchedule(
      {
        schedule: '17 * * * *',
        timeZone: 'UTC',
        memory: '1GiB',
        timeoutSeconds: 1800,
        maxInstances: 1,
        retryCount: 0,
      },
      withSentry(async () => {
        const result = await runHourly(db(), Date.now(), accountInfo, realtime);
        logger.info('Hourly run', result);
      })
    )
  : undefined;
