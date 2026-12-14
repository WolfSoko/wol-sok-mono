import { rankDaily } from './boards/rank-daily';
import { rankOnline } from './boards/rank-online';
import { acceptSubmission, giveUpSubmission } from './replays/accept';
import { checkGoogleLink } from './admin/tombstones';
import { GUEST_CLEANUP_ON, PLAY_GAMES_ON, RELAY_ON } from './config';

jest.mock('./boards/rank-daily', () => ({
  ...jest.requireActual('./boards/rank-daily'),
  rankDaily: jest.fn(async () => 'counted'),
}));
jest.mock('./boards/rank-online', () => ({
  ...jest.requireActual('./boards/rank-online'),
  rankOnline: jest.fn(async () => 'counted'),
}));
jest.mock('./admin/tombstones', () => ({
  ...jest.requireActual('./admin/tombstones'),
  checkGoogleLink: jest.fn(async () => false),
}));
jest.mock('./replays/accept', () => ({
  acceptSubmission: jest.fn(async () => 'stored'),
  giveUpSubmission: jest.fn(async () => undefined),
}));
/** The replay as `rankReplay` reads it afresh - undefined when gone. */
let mockStoredReplay: Record<string, unknown> | undefined;
jest.mock('firebase-admin/firestore', () => ({
  ...jest.requireActual('firebase-admin/firestore'),
  getFirestore: () => ({
    doc: () => ({ get: async () => ({ data: () => mockStoredReplay }) }),
  }),
}));

/** The part of a function's manifest entry the specs read. */
interface Endpoint {
  platform?: string;
  eventTrigger?: { retry?: boolean };
  scheduleTrigger?: { retryConfig?: { retryCount?: number } };
}

/** The part of a created document's event `acceptReplay` reads. */
interface CreatedEvent {
  time: string;
  params: { id: string };
  data: { data: () => Record<string, unknown> | undefined };
}

/** The part of a written document's event `rankReplay` reads. */
interface WrittenEvent {
  time: string;
  params: { id: string };
  data: {
    before: { data: () => Record<string, unknown> | undefined };
    after: { data: () => Record<string, unknown> | undefined };
  };
}

describe('the exported functions', () => {
  let functions: Record<
    string,
    | {
        __endpoint: Endpoint;
        run: (event: WrittenEvent | CreatedEvent) => unknown;
      }
    | undefined
  >;

  beforeAll(async () => {
    functions = (await import('./main')) as unknown as typeof functions;
  });

  it('keep every function with its trigger, options and secrets', () => {
    // A renamed function is deleted and deployed anew (`--force`), and a
    // changed option changes production: update the snapshot only on
    // purpose. Toggled-off functions show as null.
    const endpoints = Object.fromEntries(
      Object.keys(functions)
        .sort()
        .map((name) => [name, functions[name]?.__endpoint ?? null])
    );
    // As JSON: the manifest leaves unset options undefined.
    expect(JSON.parse(JSON.stringify(endpoints))).toMatchSnapshot();
  });

  it('are all 2nd gen, the only generation newer Node runtimes run', () => {
    // 1st gen runs no Node above 22, and Firebase deploys the codebase on
    // one runtime (#3286, #3303).
    const firstGen = Object.entries(functions)
      .filter(
        ([, fn]) => fn !== undefined && fn.__endpoint.platform !== 'gcfv2'
      )
      .map(([name]) => name);
    expect(firstGen).toEqual([]);
  });

  it('retry only where a lost event would lose a count, or is safe', () => {
    const retrying = Object.entries(functions)
      .filter(([, fn]) => fn?.__endpoint.eventTrigger?.retry === true)
      .map(([name]) => name)
      .sort();
    // acceptReplay: a failure of ours would lose a replay, and an attempt.
    // rankReplay: a stored replay it fails to rank would never count.
    // rebuildTop: a busy instance turns events away, and a rebuild is safe.
    // mirrorFriend, mirrorRequest: a lost event leaves the mirror wrong, and
    // the handler reads the list entry afresh.
    expect(retrying).toEqual([
      'acceptReplay',
      'mirrorFriend',
      'mirrorRequest',
      'rankReplay',
      'rebuildTop',
    ]);
  });

  it('never retry a command document, whose failure runCommandDocument throws on', () => {
    // A retry would run a toggles.set, a ban or a replay's feature twice.
    const commands = [
      'adminCommand',
      'replayCommand',
      ...(PLAY_GAMES_ON ? ['playGamesSignIn', 'playGamesAdoption'] : []),
    ];
    for (const name of commands) {
      const trigger = functions[name]?.__endpoint.eventTrigger;
      expect([name, trigger === undefined, trigger?.retry]).toEqual([
        name,
        false,
        false,
      ]);
    }
  });

  it('never retry the scheduled runs', () => {
    const scheduled = [
      'hourly',
      'accountSweep',
      ...(GUEST_CLEANUP_ON ? ['guestCleanup'] : []),
      ...(RELAY_ON ? ['refreshRelay'] : []),
    ];
    for (const name of scheduled) {
      expect([
        name,
        functions[name]?.__endpoint.scheduleTrigger?.retryConfig?.retryCount,
      ]).toEqual([name, 0]);
    }
  });

  it('export refreshRelay only with RELAY_ON, with the TURN key its only secret', () => {
    const endpoint = functions['refreshRelay']?.__endpoint as
      | (Endpoint & { secretEnvironmentVariables?: { key: string }[] })
      | undefined;
    expect(endpoint === undefined).toBe(!RELAY_ON);
    if (endpoint !== undefined) {
      expect(
        endpoint.secretEnvironmentVariables?.map(({ key }) => key)
      ).toEqual(['CLOUDFLARE_TURN_KEY']);
    }
  });

  it('export playGamesSignIn only with PLAY_GAMES_ON, with its client secret and the tombstone key', () => {
    const endpoint = functions['playGamesSignIn']?.__endpoint as
      | (Endpoint & { secretEnvironmentVariables?: { key: string }[] })
      | undefined;
    expect(endpoint === undefined).toBe(!PLAY_GAMES_ON);
    if (endpoint !== undefined) {
      expect(
        endpoint.secretEnvironmentVariables?.map(({ key }) => key)
      ).toEqual(['PLAY_GAMES_CLIENT_SECRET', 'BAN_TOMBSTONE_KEY']);
    }
  });

  it('export playGamesAdoption only with PLAY_GAMES_ON, without a secret', () => {
    const endpoint = functions['playGamesAdoption']?.__endpoint as
      | (Endpoint & { secretEnvironmentVariables?: { key: string }[] })
      | undefined;
    expect(endpoint === undefined).toBe(!PLAY_GAMES_ON);
    expect(endpoint?.secretEnvironmentVariables ?? []).toEqual([]);
  });

  describe('acceptReplay', () => {
    const submission = { uid: 'ada', attempt: 'd_2026-10-25_1' };
    const created = (minutesAgo: number): CreatedEvent => ({
      time: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      params: { id: 's1' },
      data: { data: () => submission },
    });

    beforeEach(() => jest.clearAllMocks());

    it('accepts a submission for an hour', async () => {
      await functions['acceptReplay']?.run(created(40));
      // After the one-time check of a Google link.
      expect(checkGoogleLink).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'ada',
        expect.any(Function),
        expect.any(Number)
      );
      expect(acceptSubmission).toHaveBeenCalledWith(
        expect.anything(),
        's1',
        submission,
        expect.any(Number)
      );
      expect(giveUpSubmission).not.toHaveBeenCalled();
    });

    it('then gives up, which voids its attempt', async () => {
      await functions['acceptReplay']?.run(created(61));
      expect(giveUpSubmission).toHaveBeenCalledWith(
        expect.anything(),
        's1',
        submission,
        expect.any(Number)
      );
      expect(acceptSubmission).not.toHaveBeenCalled();
    });
  });

  describe('rankReplay', () => {
    // Delivered again 40 minutes after the write.
    const written = Date.now() - 40 * 60_000;
    const event = (
      before: Record<string, unknown> | undefined,
      after: Record<string, unknown>
    ): WrittenEvent => ({
      time: new Date(written).toISOString(),
      params: { id: 'r1' },
      data: { before: { data: () => before }, after: { data: () => after } },
    });

    beforeEach(() => jest.clearAllMocks());

    it('ranks an online match at the time of the event', async () => {
      const after = { kind: 'online', state: 'agreed' };
      mockStoredReplay = after;
      await functions['rankReplay']?.run(
        event({ kind: 'online', state: 'waiting' }, after)
      );
      expect(rankOnline).toHaveBeenCalledWith(
        expect.anything(),
        'r1',
        expect.any(Function),
        written
      );
    });

    it('ranks a daily attempt as stored, at the time of the event', async () => {
      const after = { kind: 'daily', attempt: { id: 'd_2026-10-25_1' } };
      mockStoredReplay = { ...after, players: ['ada'] };
      await functions['rankReplay']?.run(event(undefined, after));
      expect(rankDaily).toHaveBeenCalledWith(
        expect.anything(),
        'r1',
        mockStoredReplay,
        written
      );
    });

    it('leaves a replay that is gone or answered by an earlier delivery', async () => {
      const daily = { kind: 'daily', attempt: { id: 'd_2026-10-25_1' } };
      const online = { kind: 'online', state: 'agreed' };
      for (const stored of [
        undefined,
        { ...daily, rankedReason: 'counted' },
        { ...online, rankedReason: 'pair-cap' },
      ]) {
        mockStoredReplay = stored;
        await functions['rankReplay']?.run(event(undefined, daily));
        await functions['rankReplay']?.run(
          event({ ...online, state: 'waiting' }, online)
        );
      }
      expect(rankDaily).not.toHaveBeenCalled();
      expect(rankOnline).not.toHaveBeenCalled();
    });

    it('drops an event older than an hour', async () => {
      mockStoredReplay = { kind: 'daily', attempt: { id: 'd_2026-10-25_1' } };
      await functions['rankReplay']?.run({
        ...event(undefined, mockStoredReplay),
        time: new Date(Date.now() - 61 * 60_000).toISOString(),
      });
      expect(rankDaily).not.toHaveBeenCalled();
    });
  });
});
