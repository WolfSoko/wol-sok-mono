import type { FirebaseConnection } from '@wolsok/feat-bacteria-cloud';
import { parseAdminStats, snapshotHour } from './admin-stats';
import type { Snapshot } from './usage-history';

/** What a read of the snapshots hands on. */
export interface SnapshotReader {
  next(snapshots: Snapshot[]): void;
  failed(error: unknown): void;
}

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
  // of an hour from `start` on is older.
  const query = dbSdk.query(
    dbSdk.collection(db, 'adminStats'),
    dbSdk.where('at', '>=', dbSdk.Timestamp.fromMillis(start)),
    dbSdk.orderBy('at')
  );
  const hourly = (docs: readonly { id: string; data(): object }[]) =>
    docs.flatMap((doc): Snapshot[] => {
      const hour = snapshotHour(doc.id);
      const stats = parseAdminStats(doc.data() as Record<string, unknown>);
      return hour === null || stats === null ? [] : [{ hour, stats }];
    });
  if (live) {
    return dbSdk.onSnapshot(
      query,
      ({ docs }) => reader.next(hourly(docs)),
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
