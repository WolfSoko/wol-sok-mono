import type { DocumentReference, DocumentSnapshot } from 'firebase/firestore';
import { EMPTY, filter, firstValueFrom, Observable, of, switchMap } from 'rxjs';
import type { FirebaseConnection } from './firebase-connection';
import type { GameStorage } from './game-storage';
import type { UpdateOptions } from './stored-values';
import { beforeRetry, errorCode } from './retry';
import { parseJson } from '@wolsok/utils-json';

/**
 * Errors after which trying again cannot help: the rules refuse the write -
 * it belongs to a player no longer signed in - or the value is not one
 * Firestore takes.
 */
const FINAL_ERRORS = new Set(['permission-denied', 'invalid-argument']);

/**
 * How many ids of changes made once a document remembers (`applied`), the
 * latest ones. A change made again after this many others were made once
 * under the key would land twice; the game makes one once a sign-in.
 */
export const APPLIED_LIMIT = 20;

/**
 * The game's storage in Firestore, a document per player and key -
 * `players/{uid}/storage/{key}` - holding the value as JSON, so any plain
 * JSON value fits, nested arrays too. It answers for whoever plays
 * (`playerIds`): on a switch, `watch` moves on to the next player's value.
 *
 * Changes queue per key and run as transactions in turn, each on the latest
 * stored value, so a count lands exactly once. A change made once by its id
 * (`UpdateOptions.once`) lists the id in the document beside the JSON
 * (`applied`), in the same transaction, and every later write keeps it.
 * A change that fails offline waits to be online and runs then; one queued as a player signs out is
 * refused by the rules and dropped; `update` resolves once its change is
 * stored or dropped. The queue lives as long as the page: a change not
 * stored when the page closes is lost here - `playerDocument` keeps what
 * its changes held on the device until then and lands it on the next
 * visit (#2820). While a ban holds (ADR 0012), whose writes the rules refuse, the
 * queue waits as it does offline - rather than have the cache roll every
 * save back - and runs once the ban ends, if the page is still open.
 */
export class FirestoreGameStorage implements GameStorage {
  /** The JSON last seen under each document, to skip writes that change nothing. */
  private readonly seen = new Map<string, string | null>();
  private readonly queues = new Map<string, Promise<void>>();

  public constructor(
    private readonly connection: FirebaseConnection,
    /** Whoever plays, null while nobody does. */
    private readonly playerIds: Observable<string | null>,
    /** True while a ban holds the player - their writes wait meanwhile. */
    private readonly held: Observable<boolean> = of(false)
  ) {}

  public watch(key: string): Observable<unknown> {
    return this.playerIds.pipe(
      switchMap((uid) => (uid === null ? EMPTY : this.snapshots(uid, key)))
    );
  }

  public write(key: string, value: unknown): void {
    const json = JSON.stringify(value);
    const { dbSdk } = this.connection;
    void this.enqueue(key, async (ref) => {
      // The snapshot of the write itself, which comes at once, updates `seen`.
      if (json === undefined || this.seen.get(ref.path) === json) {
        return;
      }
      // Not awaited: offline, Firestore keeps the write and sends it later.
      // Merged, so the ids of the changes made once stay listed.
      dbSdk
        .setDoc(ref, stored(dbSdk, json), { merge: true })
        .catch((error: unknown) =>
          console.error(`Could not store ${key}`, error)
        );
    });
  }

  public update(
    key: string,
    change: (stored: unknown) => unknown,
    { once }: UpdateOptions = {}
  ): Promise<boolean> {
    const { db, dbSdk } = this.connection;
    return this.enqueue(key, async (ref) => {
      for (let attempt = 0; ; attempt++) {
        try {
          await dbSdk.runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(ref);
            const applied = appliedOf(snapshot);
            if (once !== undefined && applied.includes(once)) {
              return;
            }
            const before = jsonOf(snapshot);
            const after = JSON.stringify(change(parseJson(before)));
            // A change made once is listed even where it changed nothing,
            // so a later value it would change does not make it again.
            if (
              after !== undefined &&
              (after !== before || once !== undefined)
            ) {
              const listed = once === undefined ? applied : [...applied, once];
              transaction.set(
                ref,
                stored(dbSdk, after, listed.slice(-APPLIED_LIMIT))
              );
            }
          });
          return true;
        } catch (error) {
          if (FINAL_ERRORS.has(errorCode(error))) {
            console.error(`Could not store ${key}`, error);
            return false;
          }
          await beforeRetry(attempt);
        }
      }
    });
  }

  /**
   * Runs `task` on the document of the key for the player playing now - or
   * the next one, when nobody does yet - after the tasks queued before it.
   * Resolves as the task does, false when it failed.
   */
  private enqueue<T>(
    key: string,
    task: (ref: DocumentReference) => Promise<T>
  ): Promise<T | false> {
    // Nobody plays between a sign-out and the next guest: what is stored
    // meanwhile is the next guest's.
    const player = firstValueFrom(
      this.playerIds.pipe(filter((uid): uid is string => uid !== null))
    );
    const queued = (this.queues.get(key) ?? Promise.resolve())
      .then(async () => {
        const uid = await player;
        await firstValueFrom(this.held.pipe(filter((held) => !held)));
        return task(this.document(uid, key));
      })
      .catch((error: unknown) => {
        console.error(`Could not store ${key}`, error);
        return false as const;
      });
    this.queues.set(
      key,
      queued.then(() => undefined)
    );
    return queued;
  }

  private snapshots(uid: string, key: string): Observable<unknown> {
    const { dbSdk } = this.connection;
    const ref = this.document(uid, key);
    return new Observable((subscriber) =>
      dbSdk.onSnapshot(
        ref,
        (snapshot) => {
          const json = jsonOf(snapshot);
          this.seen.set(ref.path, json);
          subscriber.next(parseJson(json));
        },
        (error) => {
          console.error(`Could not read ${key}`, error);
          subscriber.next(null);
        }
      )
    );
  }

  private document(uid: string, key: string): DocumentReference {
    const { db, dbSdk } = this.connection;
    return dbSdk.doc(db, 'players', uid, 'storage', key);
  }
}

/**
 * The document as the rules expect it: the JSON, when it was written and
 * the ids of the changes made once, where there are any.
 */
function stored(
  dbSdk: FirebaseConnection['dbSdk'],
  json: string,
  applied: readonly string[] = []
) {
  const value = { json, updatedAt: dbSdk.serverTimestamp() };
  return applied.length === 0 ? value : { ...value, applied };
}

/** The ids of the changes made once a document lists. */
function appliedOf(snapshot: DocumentSnapshot): readonly string[] {
  const applied: unknown = snapshot.get('applied');
  return Array.isArray(applied)
    ? applied.filter((id): id is string => typeof id === 'string')
    : [];
}

/** The JSON a document holds, null when there is none. */
function jsonOf(snapshot: DocumentSnapshot): string | null {
  const json: unknown = snapshot.get('json');
  return typeof json === 'string' ? json : null;
}
