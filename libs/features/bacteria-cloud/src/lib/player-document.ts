import { inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ignoreElements,
  map,
  merge as mergeStreams,
  Observable,
  switchMap,
  take,
  tap,
} from 'rxjs';
import { GameAccount, PlayerSwitch } from './game-account';
import { GameStorage } from './game-storage';
import { DeviceStorage } from './device-storage';
import {
  droppedEntry,
  parseUnsaved,
  pendingAdoptionsKey,
  storedUnsaved,
  UnsavedChanges,
  unsavedEntry,
  unsavedKey,
  unsavedOf,
  withoutUnchanged,
  withoutUnsaved,
  withUnsaved,
} from './unsaved-changes';

/** What a document of the player's data is made of. */
export interface PlayerDocumentOptions<T> {
  /** The key it is kept under, in `GameStorage` and in `DeviceStorage`. */
  key: string;
  /** Reads a stored value - whatever it is - as the document's. */
  parse: (stored: unknown) => T;
  /** What a player holds before the storage told anything. */
  empty: T;
  /** What is held once the storage told a value: never less than either. */
  merge: (held: T, stored: T) => T;
  /** The stored value with data from elsewhere - a guest's, the device's - added, once. */
  adopt: (stored: T, guest: T) => T;
  /** True for the same value: it changes nothing held, and an empty one is not adopted. */
  equal?: (a: T, b: T) => boolean;
  /** Called as another player takes over, after the document started over. */
  onSwitch?: () => void;
  /**
   * Called with what is held after each value the storage told, with the
   * document's `apply` - the storage may answer while it is being created.
   */
  onStored?: (value: T, apply: PlayerDocument<T>['apply']) => void;
}

/** The player's data under a key, following whoever plays. */
export interface PlayerDocument<T> {
  /** What is held here: the stored value merged with what changed since. */
  readonly value: Signal<T>;
  /** True once the storage has answered for the player - before, nothing is known yet. */
  readonly loaded: Signal<boolean>;
  /**
   * Holds `value` here and writes `write` of the stored value - applied to
   * the latest one, so what another tab or device stored is not lost.
   */
  apply(value: T, write: (stored: T) => T): void;
}

/**
 * Keeps the player's data under a key of the game storage and follows the
 * player (`GameAccount.players`): on a switch it starts over from the next
 * player's, unless a guest signed in to an account that played elsewhere -
 * then the guest's data joins the account's, once: kept on the device as a
 * pending adoption until the cloud stored it, so a page closed before that
 * leaves it for the account's next start here, which lands it by its id,
 * once however often it is made (#3036). The first player of a
 * visit with the cloud also gets what this device kept under the key before
 * the cloud, once: the device's copy goes only once the cloud stored it.
 *
 * With the cloud, what the page holds after a change also stays on the
 * device (`unsaved-changes.ts`) until the cloud stored the change: a page
 * closed before that leaves it for the player's next visit here, which
 * merges it in. `merge` can only gain, so landing it twice changes nothing.
 *
 * Call it in an injection context, a service's field initialiser; it stops
 * with that context.
 */
export function playerDocument<T>(
  options: PlayerDocumentOptions<T>
): PlayerDocument<T> {
  const { key, parse, empty, merge, adopt, onSwitch, onStored } = options;
  const equal = options.equal ?? Object.is;
  const storage = inject(GameStorage);
  const account = inject(GameAccount);
  const device = inject(DeviceStorage);
  const value = signal(empty, { equal });
  const loaded = signal(false);
  const unsaved = unsavedChanges(device, key, account.cloud, merge);
  const adoptions = pendingAdoptions(device, key);
  /** Whoever plays, null between a sign-out and the next guest. */
  let player: string | null = null;

  /** Stores a change; resolves true once it is kept on the device too. */
  const store = (next: T, write: (stored: T) => T): Promise<boolean> => {
    const settled = storage.update(key, (stored) => write(parse(stored)));
    return player === null
      ? Promise.resolve(false)
      : unsaved.keep(player, next, settled);
  };

  const apply = (next: T, write: (stored: T) => T): void => {
    value.set(next);
    void store(next, write);
  };

  /** Adds `guest` to the stored value - once, where it has an `id`. */
  const adoptOnce = (guest: T, id?: string): Promise<boolean> => {
    // An empty value with an id still lists the id: the functions check
    // every document's for a proven adoption (#3187).
    if (id === undefined && equal(guest, empty)) {
      return Promise.resolve(true);
    }
    return storage.update(key, (stored) => adopt(parse(stored), guest), {
      once: id,
    });
  };

  /**
   * Lands a pending adoption and takes it off the device once the storage
   * stored it. One the storage dropped stays for the account's next start:
   * the rules refuse it after a sign-out, though the account takes it later.
   */
  const landAdoption = (
    id: string,
    guest: T,
    recorded: Promise<unknown>
  ): Promise<boolean> =>
    Promise.all([adoptOnce(guest, id), recorded]).then(([stored]) => {
      if (stored) {
        adoptions.remove(id);
      }
      return stored;
    });

  const switchTo = ({
    playerId,
    adoptsGuest,
    adoption: receipt,
  }: PlayerSwitch): void => {
    const guest = value();
    // A value that never loaded is not the guest's: its adoption proves
    // nothing to the functions (#3187), so it lands no receipt.
    const adoption = loaded() ? receipt : undefined;
    if (receipt !== undefined && adoption === undefined) {
      receipt.landed(Promise.resolve(false));
    }
    loaded.set(false);
    value.set(empty);
    onSwitch?.();
    if (!adoptsGuest || (adoption === undefined && equal(guest, empty))) {
      return;
    }
    if (playerId === null || !account.cloud) {
      void adoptOnce(guest);
      return;
    }
    const id = adoption?.id ?? uniqueId();
    const stored = landAdoption(
      id,
      guest,
      adoptions.record(id, playerId, guest)
    );
    adoption?.landed(stored);
  };

  /**
   * Lands what is left pending for the player on the device: adoptions of
   * pages closed before the cloud stored them. Each lands once by its id,
   * so one that did land, or that another page still lands, adds nothing.
   */
  const landPendingAdoptions = (owner: string): Observable<never> =>
    adoptions.of(owner).pipe(
      tap((pending) => {
        for (const [id, { value: guest }] of Object.entries(pending)) {
          void landAdoption(id, parse(guest), Promise.resolve());
        }
      }),
      ignoreElements()
    );

  /**
   * Hands the device's copy to the player, once: kept as an unsaved change
   * first, then taken off the device, so a second page never adopts it too
   * and a page closed before the cloud has it leaves it for the next visit.
   */
  const deviceCopy = (): Observable<never> =>
    device.watch(key).pipe(
      take(1),
      tap((stored) => {
        if (stored === null) {
          return;
        }
        const copy = parse(stored);
        const adopted = adoptOnce(copy);
        // Off the device once the journal took it - and also where it took
        // nothing (storage full): a copy left there would be adopted again
        // by every page starting before the cloud stored it.
        const kept =
          player === null
            ? Promise.resolve(false)
            : unsaved.keep(player, copy, adopted);
        void kept.then(() => device.write(key, null));
      }),
      ignoreElements()
    );

  /**
   * Applies what is left unsaved for the player on the device, as a change
   * of this one: other pages' entries, and this page's own when the player
   * plays here again after a switch (its change may still wait).
   */
  const replayUnsaved = (owner: string): Observable<never> =>
    unsaved.of(owner).pipe(
      tap(({ others: read, own }) => {
        const values = [...Object.values(read), ...Object.values(own)].map(
          ({ value }) => parse(value)
        );
        if (values.length === 0) {
          return;
        }
        const left = values.reduce(merge, empty);
        const next = merge(value(), left);
        value.set(next);
        // The entries read go only once this page's entry holds them.
        void store(next, (stored) => merge(stored, left)).then((kept) => {
          if (kept) {
            unsaved.drop(read);
          }
        });
      }),
      ignoreElements()
    );

  account.players
    .pipe(
      switchMap((playerSwitch, index) => {
        if (index > 0) {
          switchTo(playerSwitch);
        }
        player = playerSwitch.playerId;
        const stored = storage.watch(key);
        if (!account.cloud) {
          return stored;
        }
        const handOver = [
          ...(index === 0 ? [deviceCopy()] : []),
          ...(player === null
            ? []
            : [replayUnsaved(player), landPendingAdoptions(player)]),
        ];
        return mergeStreams(...handOver, stored);
      }),
      map(parse),
      takeUntilDestroyed()
    )
    .subscribe((stored) => {
      value.set(merge(value(), stored));
      loaded.set(true);
      onStored?.(value(), apply);
    });

  return { value: value.asReadonly(), loaded: loaded.asReadonly(), apply };
}

/** The unsaved changes of a document on this device, as this page keeps them. */
interface UnsavedJournal<T> {
  /**
   * Keeps what the page holds for the player, merged into what it kept
   * before, until `settled` says it is stored and no later change waits;
   * a change the storage drops is kept apart, for the player's next start.
   * Resolves true once it is on the device, false when the device refused.
   */
  keep(player: string, value: T, settled: Promise<boolean>): Promise<boolean>;
  /**
   * The player's changes on the device, read once: those of other pages
   * and this page's own entry, which only this page clears.
   */
  of(
    player: string
  ): Observable<{ others: UnsavedChanges; own: UnsavedChanges }>;
  /** Removes the changes read, unless another page wrote them again since. */
  drop(read: UnsavedChanges): void;
}

/** A journal of a key's unsaved changes in the device storage; none without the cloud. */
function unsavedChanges<T>(
  device: GameStorage,
  key: string,
  cloud: boolean,
  merge: (held: T, other: T) => T
): UnsavedJournal<T> {
  const page = uniqueId();
  const journalKey = unsavedKey(key);
  /** What this page kept per player since the last change stored. */
  const kept = new Map<string, { value: T }>();
  /** Numbers the entries of changes the storage dropped. */
  let drops = 0;
  /**
   * Per player, the dropped changes not yet kept apart - Infinity once the
   * device refused one: while any is, the page entry may be the only copy
   * left, so the page does not clear it (never again after a refusal).
   */
  const pinned = new Map<string, number>();
  const change = (
    edit: (changes: UnsavedChanges) => UnsavedChanges
  ): Promise<boolean> =>
    device.update(journalKey, (stored) =>
      storedUnsaved(edit(parseUnsaved(stored)))
    );

  return {
    keep(player, value, settled) {
      if (!cloud) {
        return Promise.resolve(false);
      }
      const entry = unsavedEntry(page, player);
      const before = kept.get(player);
      const held = {
        value: before === undefined ? value : merge(before.value, value),
      };
      kept.set(player, held);
      void settled.then((stored) => {
        if (!stored) {
          // A later change that is stored carries only its own part, so the
          // dropped one moves to an entry this page never clears.
          const dropped = droppedEntry(entry, ++drops);
          // Pinned at once, so a later change stored before this write ran
          // does not clear the page entry meanwhile; unpinned only once every
          // dropped change of the player is kept apart.
          pinned.set(player, (pinned.get(player) ?? 0) + 1);
          void change((changes) =>
            withUnsaved(changes, dropped, { player, value: held.value })
          ).then((keptApart) => {
            const left = keptApart ? (pinned.get(player) ?? 1) - 1 : Infinity;
            if (left === 0) {
              pinned.delete(player);
            } else {
              pinned.set(player, left);
            }
          });
        } else if (kept.get(player) === held && !pinned.has(player)) {
          kept.delete(player);
          void change((changes) => withoutUnsaved(changes, [entry]));
        }
      });
      return change((changes) =>
        withUnsaved(changes, entry, { player, value: held.value })
      );
    },
    of(player) {
      const own = unsavedEntry(page, player);
      return device.watch(journalKey).pipe(
        take(1),
        map((stored) => {
          const theirs = unsavedOf(parseUnsaved(stored), player);
          const others = withoutUnsaved(theirs, [own]);
          return { others, own: own in theirs ? { [own]: theirs[own] } : {} };
        })
      );
    },
    drop(read) {
      void change((changes) => withoutUnchanged(changes, read));
    },
  };
}

/** The adoptions this page started or found pending on the device. */
interface PendingAdoptions {
  /** Keeps an adoption on the device; resolves once the device answered. */
  record(id: string, player: string, guest: unknown): Promise<boolean>;
  /**
   * The player's adoptions on the device, read once - without those this
   * page started or found before, which it lands already.
   */
  of(player: string): Observable<UnsavedChanges>;
  /** Takes an adoption off the device. */
  remove(id: string): void;
}

/** The pending adoptions of a key in the device storage. */
function pendingAdoptions(device: GameStorage, key: string): PendingAdoptions {
  const journalKey = pendingAdoptionsKey(key);
  /** The ids this page lands, so it never starts one twice. */
  const landing = new Set<string>();
  const change = (
    edit: (changes: UnsavedChanges) => UnsavedChanges
  ): Promise<boolean> =>
    device.update(journalKey, (stored) =>
      storedUnsaved(edit(parseUnsaved(stored)))
    );

  return {
    record(id, player, guest) {
      landing.add(id);
      return change((changes) =>
        withUnsaved(changes, id, { player, value: guest })
      );
    },
    of(player) {
      return device.watch(journalKey).pipe(
        take(1),
        map((stored) => {
          const theirs = unsavedOf(parseUnsaved(stored), player);
          const fresh = withoutUnsaved(theirs, [...landing]);
          Object.keys(fresh).forEach((id) => landing.add(id));
          return fresh;
        })
      );
    },
    remove(id) {
      void change((changes) => withoutUnsaved(changes, [id]));
    },
  };
}

/** Names this page, or a change, apart from every other of the device. */
function uniqueId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}
