/** The friend lists' mirrors into the Realtime Database. */
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { withSentry } from '../error-reports';
import { db, givesUp, realtime } from '../runtime';
import { type MirroredList, mirrorListing } from '../social/mirror';

/**
 * Mirrors a player's friend list, and the friend requests, into the
 * Realtime Database (`statusReaders`, `listedBy` - see `mirrorListing`).
 * Retried for an hour (`RETRY_FOR_MS`): a lost event would leave the
 * mirror wrong until the next backfill, and the handler reads the entry
 * afresh, so a retry is safe.
 */
function mirrorOf(list: MirroredList) {
  return onDocumentWritten(
    {
      document: `players/{owner}/${list}/{other}`,
      memory: '256MiB',
      cpu: 'gcf_gen1',
      retry: true,
    },
    withSentry(async (event) => {
      const path = `players/${event.params.owner}/${list}/${event.params.other}`;
      if (givesUp('mirrorListing', path, event.time, Date.now())) {
        return;
      }
      await mirrorListing(
        db(),
        realtime,
        list,
        event.params.owner,
        event.params.other
      );
    })
  );
}

/** `players/{owner}/friends/{friend}` into `statusReaders` and `listedBy`. */
export const mirrorFriend = mirrorOf('friends');

/** `players/{owner}/requests/{from}` into `listedBy`. */
export const mirrorRequest = mirrorOf('requests');
