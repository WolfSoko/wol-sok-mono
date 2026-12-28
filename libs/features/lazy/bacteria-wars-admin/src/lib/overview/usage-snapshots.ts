import type { FirebaseConnection } from '@wolsok/feat-bacteria-cloud';
import { parseAdminStats, snapshotHour } from './admin-stats';
import { HOUR_MS, type Snapshot } from './usage-history';

/** What a read of the snapshots hands on. */
export interface SnapshotReader {
  next(snapshots: Snapshot[]): void;
  failed(error: unknown): void;
}

/** How many hours lie from `start` to the running one, both included. */
const hoursSince = (start: number) =>
  Math.floor((Date.now() - start) / HOUR_MS) + 1;

/**
 * Reads the hourly snapshots from `start` on: once, or with `live` again on
 * every new one. Returns what ends the read; nothing is handed on after.
 */
export function readSnapshots(
  { db, dbSdk }: FirebaseConnection,
  { start, live }: { start: number; live: boolean },
  reader: SnapshotReader
): () => void {
  // By `at`, which `now` carries too (dropped below): a range on one field
  // has its index by default. A snapshot is written within its hour, so none
  // of an hour from `start` on is older. Newest first with a limit (one more
  // for `now`), a live read slides on with the time instead of growing.
  const query = dbSdk.query(
    dbSdk.collection(db, 'adminStats'),
    dbSdk.where('at', '>=', dbSdk.Timestamp.fromMillis(start)),
    dbSdk.orderBy('at', 'desc'),
    dbSdk.limit(hoursSince(start) + 1)
  );
  const hourly = (docs: readonly { id: string; data(): object }[]) =>
    docs.flatMap((doc): Snapshot[] => {
      const hour = snapshotHour(doc.id);
      const stats = parseAdminStats(doc.data() as Record<string, unknown>);
      return hour === null || stats === null ? [] : [{ hour, stats }];
    });
  if (live) {
    // Like the daily read, from the server only: a cached result may hold part
    // of the range. Metadata changes are asked for, since a server answer equal
    // to the cache would otherwise tell nobody.
    return dbSdk.onSnapshot(
      query,
      { includeMetadataChanges: true },
      ({ docs, metadata }) => metadata.fromCache || reader.next(hourly(docs)),
      (error) => reader.failed(error)
    );
  }
  let ended = false;
  // From the server only: offline, `getDocs` answers with what the cache holds,
  // which would pass for the whole range.
  dbSdk.getDocsFromServer(query).then(
    ({ docs }) => ended || reader.next(hourly(docs)),
    (error: unknown) => ended || reader.failed(error)
  );
  return () => {
    ended = true;
  };
}
