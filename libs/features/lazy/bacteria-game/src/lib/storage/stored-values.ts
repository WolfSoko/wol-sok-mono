import type { Observable } from 'rxjs';

/** How a change is made. */
export interface UpdateOptions {
  /**
   * Names a change that must land once, however often it is made again -
   * on the next visit, in another tab: the storage remembers the id with
   * the change it landed, and skips the change for an id it remembers.
   */
  once?: string;
}

/**
 * A store of plain JSON values by key, the contract of `GameStorage` (the
 * player's progress) and `DeviceStorage` (this device's settings). Its own
 * file, free of either one's backend, so what reads only the device's
 * settings - the install offer at start - loads none of the game's cloud
 * (#3427).
 */
export abstract class StoredValues {
  /**
   * The value stored under a key - null when there is none or it is
   * unreadable - and the value again whenever it changes elsewhere: in
   * another tab, or later on another device. The first value may come at
   * once or later.
   */
  public abstract watch(key: string): Observable<unknown>;

  /**
   * Stores a value under a key, replacing what was there. A value equal to
   * the stored one is no write at all - a Firestore backend compares with its
   * latest snapshot, as every write there is billed.
   */
  public abstract write(key: string, value: unknown): void;

  /**
   * Stores what `change` makes of the latest value stored under a key - null
   * when there is none - and skips the write when that changes nothing, as
   * `write` does. A backend shared between devices may apply it later,
   * once it is online, and call `change` more than once, so `change` must not
   * have side effects. Changes that merge and can only gain come to the same
   * however often they land; a change that adds to a count must land exactly
   * once - a transaction does that.
   *
   * Resolves true once the change is stored - or found to change nothing -
   * and false once the backend dropped it for good; it never rejects. A
   * change that waits to be online stays unresolved meanwhile, and one the
   * page leaves behind when it closes never resolves.
   *
   * With `once`, a backend shared between devices lands the change only if
   * no change with that id landed before under the key; one found to have
   * landed resolves true too. The browser's backend lands every change at
   * once, so nothing is made again, and ignores it.
   */
  public abstract update(
    key: string,
    change: (stored: unknown) => unknown,
    options?: UpdateOptions
  ): Promise<boolean>;
}
