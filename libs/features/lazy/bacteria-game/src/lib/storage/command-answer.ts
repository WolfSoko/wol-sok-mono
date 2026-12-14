import type { DocumentReference, DocumentSnapshot } from 'firebase/firestore';
import { filter, firstValueFrom, from, Observable, take, timeout } from 'rxjs';
import type { FirebaseConnection } from './firebase-connection';

/**
 * Writes a command document (ADR 0011, 0012) and waits for the write, at
 * most `ms`: the rules let the writer read it back only once it exists.
 * An offline device holds the write until it is back, so the wait has an
 * end; the write still goes once online, and TTL takes it then. Rejects
 * with the SDK's error (`permission-denied` for one the rules refuse) or
 * a timeout.
 */
export async function writeCommand(
  { dbSdk }: FirebaseConnection,
  ref: DocumentReference,
  data: Record<string, unknown>,
  ms: number
): Promise<void> {
  await firstValueFrom(from(dbSdk.setDoc(ref, data)).pipe(timeout(ms)));
}

/**
 * The command document once the functions wrote its `result`, waited for
 * at most `ms` - rejects on a timeout or a refused read.
 */
export function commandAnswer(
  { dbSdk }: FirebaseConnection,
  ref: DocumentReference,
  ms: number
): Promise<DocumentSnapshot> {
  return firstValueFrom(
    new Observable<DocumentSnapshot>((subscriber) =>
      dbSdk.onSnapshot(
        ref,
        (snapshot) => subscriber.next(snapshot),
        (error) => subscriber.error(error)
      )
    ).pipe(
      filter((snapshot) => snapshot.get('result') !== undefined),
      take(1),
      timeout(ms)
    )
  );
}
