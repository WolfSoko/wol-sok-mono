import { firstValueFrom } from 'rxjs';
import { LateGameStorage } from '../testing/late-game-storage';
import {
  type MatchPlan,
  replayFromBytes,
  replayOf,
} from '@wolsok/feat-shared-bacteria-engine';
import type { ReplayListing } from './replay-records';
import {
  backfilled,
  LOCAL_REPLAYS_KEY,
  LocalGameReplays,
  MAX_LOCAL_REPLAYS,
  parseLocalReplays,
  type ReadPlayback,
} from './local-game-replays';

/** How long a spec waits for the replays to answer before it fails. */
const ANSWER_LIMIT_MS = 3_000;

const PLAN: MatchPlan = {
  levelId: 'petri-dish',
  mode: 'vs-computer',
  difficulty: 'normal',
  colors: ['orange', 'blue'],
  headStart: 0,
  width: 320,
  height: 180,
  seed: 7,
};
const REPLAY = replayOf(
  PLAN,
  'cpu',
  120,
  { steers: [[0, 0, 1, 0]], drags: [], boosts: [], weapons: [] },
  { outcome: { endedBy: 'time', winnerSeat: 0 }, checksum: 99 }
);

describe('LocalGameReplays', () => {
  let storage: LateGameStorage;
  let replays: LocalGameReplays;

  beforeEach(() => {
    storage = new LateGameStorage();
    replays = new LocalGameReplays(storage);
  });

  /**
   * Answers the storage on every turn until `work` is done, then once more
   * for what it asked last. The replays' compression runs on Node's thread
   * pool, so no fixed number of turns covers it on a busy machine. Fails
   * once `ANSWER_LIMIT_MS` ran out, so a hung call names itself and stops
   * answering before the next test's storage comes.
   */
  async function answered<T>(work: Promise<T>): Promise<T> {
    let done = false;
    work.then(
      () => (done = true),
      () => (done = true)
    );
    const deadline = Date.now() + ANSWER_LIMIT_MS;
    while (!done) {
      if (Date.now() >= deadline) {
        throw new Error('Timed out waiting for the replays to answer');
      }
      storage.flush();
      await new Promise((resolve) => setTimeout(resolve));
    }
    storage.flush();
    return work;
  }

  async function submitted(hint: number): Promise<string> {
    return (await answered(replays.submit({ replay: REPLAY, hint }))) as string;
  }

  function listed(): Promise<ReplayListing[]> {
    return answered(replays.listMine());
  }

  /** Rewrites every stored entry as `change` says. */
  async function rewriteStored(
    change: (entry: Record<string, unknown>) => Record<string, unknown>
  ): Promise<void> {
    await answered(
      storage.update(LOCAL_REPLAYS_KEY, (stored) =>
        (stored as Record<string, unknown>[]).map(change)
      )
    );
  }

  it('keeps a replay on the device, saved once the storage answered', async () => {
    const seen: boolean[] = [];
    const id = (await replays.submit({ replay: REPLAY, hint: 33 })) as string;
    replays.watchSaved(id).subscribe((saved) => seen.push(saved));
    expect(seen).toEqual([]);

    storage.flush();

    expect(seen).toContain(true);
    expect(await listed()).toEqual([
      expect.objectContaining({
        id,
        kind: 'computer',
        levelId: 'petri-dish',
        ticks: 120,
        endedBy: 'time',
        winnerSeat: 0,
        hint: 33,
        state: 'submitted',
        simulation: 'cpu',
      }),
    ]);
    const read = await answered(replays.replayBytes(id));
    expect(read).not.toBeNull();
    expect(await replayFromBytes(read as Uint8Array<ArrayBuffer>)).toEqual(
      REPLAY
    );
  });

  it('keeps only the newest replays', async () => {
    const now = jest.spyOn(Date, 'now');
    for (let i = 0; i <= MAX_LOCAL_REPLAYS; i++) {
      now.mockReturnValue(1000 + i);
      await submitted(i);
    }
    now.mockRestore();

    const kept = parseLocalReplays(storage.stored(LOCAL_REPLAYS_KEY));
    expect(kept).toHaveLength(MAX_LOCAL_REPLAYS);
    expect(kept[0].hint).toBe(MAX_LOCAL_REPLAYS);
    expect(kept.some((replay) => replay.hint === 0)).toBe(false);
  });

  it('removes a replay on request, and refuses what needs the server', async () => {
    const id = await submitted(1);

    const removed = (await answered(
      replays.sendCommand('remove', id)
    )) as string;
    const featured = (await answered(
      replays.sendCommand('feature', id)
    )) as string;

    expect(await firstValueFrom(replays.watchCommand(removed))).toEqual({
      ok: true,
    });
    expect(await firstValueFrom(replays.watchCommand(featured))).toEqual({
      ok: false,
      error: 'no-cloud',
    });
    expect(parseLocalReplays(storage.stored(LOCAL_REPLAYS_KEY))).toEqual([]);
  });

  it('deletes a replay on "Delete" (forget) too', async () => {
    const id = await submitted(1);

    const forgotten = (await answered(
      replays.sendCommand('forget', id)
    )) as string;

    expect(await firstValueFrom(replays.watchCommand(forgotten))).toEqual({
      ok: true,
    });
    expect(parseLocalReplays(storage.stored(LOCAL_REPLAYS_KEY))).toEqual([]);
  });

  describe('with entries kept before the store wrote their simulation', () => {
    /** Bytes that are no base64 at all. */
    const BROKEN = '!!!';
    /** Base64 that decodes but does not inflate. */
    const UNREAD = 'AAAA';
    let id: string;
    let unread: string;
    let readable: Record<string, unknown>;
    let unreadAsKept: Record<string, unknown>;

    beforeEach(async () => {
      id = await submitted(33);
      unread = await submitted(34);
      const broken = await submitted(35);
      const bytes: Record<string, string> = {
        [unread]: UNREAD,
        [broken]: BROKEN,
      };
      readable = (storage.stored(LOCAL_REPLAYS_KEY) as { id: string }[]).find(
        (entry) => entry.id === id
      ) as Record<string, unknown>;
      await rewriteStored(({ simulation: _simulation, ...old }) => ({
        ...old,
        bytes: bytes[old['id'] as string] ?? old['bytes'],
      }));
      unreadAsKept = (
        storage.stored(LOCAL_REPLAYS_KEY) as { id: string }[]
      ).find((entry) => entry.id === unread) as Record<string, unknown>;
    });

    it('lists the one whose bytes read, with its simulation from them', async () => {
      expect(await listed()).toEqual([
        expect.objectContaining({ id, simulation: 'cpu' }),
      ]);
    });

    it('writes what it read back once, removes broken bytes and keeps what did not read for next time', async () => {
      await listed();

      expect(storage.stored(LOCAL_REPLAYS_KEY)).toEqual([
        unreadAsKept,
        readable,
      ]);
      await rewriteStored((entry) => ({ ...entry, bytes: UNREAD }));
      expect(await listed()).toEqual([
        expect.objectContaining({ id, simulation: 'cpu' }),
      ]);
    });

    it('writes nothing when no bytes read', async () => {
      await listed();
      const update = jest.spyOn(storage, 'update');

      await listed();

      expect(update).not.toHaveBeenCalled();
    });
  });

  it('neither reads nor writes entries that carry their simulation', async () => {
    await submitted(33);
    await rewriteStored((entry) => ({ ...entry, bytes: 'AAAA' }));
    const update = jest.spyOn(storage, 'update');

    expect(await listed()).toHaveLength(1);
    expect(update).not.toHaveBeenCalled();
  });

  describe('backfilled', () => {
    const OLD = { id: 'a', bytes: 'x', levelId: 'petri-dish' };
    const PLAYBACK = {
      balanceVersion: 4,
      replayVersion: 3,
      simulation: 'gpu-int',
      ladder: 2,
    };

    it('adds what was read to the entries still lacking it, removes the broken and keeps the rest', () => {
      expect(
        backfilled(
          [OLD, { ...OLD, id: 'b' }, { ...OLD, id: 'c' }],
          new Map<string, ReadPlayback>([
            ['a', PLAYBACK],
            ['b', 'broken'],
          ])
        )
      ).toEqual([
        { ...OLD, ...PLAYBACK },
        { ...OLD, id: 'c' },
      ]);
    });

    it('leaves an entry that gained its simulation meanwhile, and a deleted one, as they are', () => {
      const gained = { ...OLD, simulation: 'cpu', balanceVersion: 5 };
      const read = new Map<string, ReadPlayback>([
        ['a', PLAYBACK],
        ['gone', 'broken'],
      ]);

      expect(backfilled([gained], read)).toEqual([gained]);
      expect(backfilled(null, read)).toBeNull();
    });
  });

  it('reads a damaged entry as nothing kept', () => {
    expect(parseLocalReplays('nonsense')).toEqual([]);
    expect(parseLocalReplays([{ id: 'x' }, null])).toEqual([]);
  });
});
