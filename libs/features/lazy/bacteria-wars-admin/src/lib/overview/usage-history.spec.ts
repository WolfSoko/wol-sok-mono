import { type AdminStats, parseAdminStats } from './admin-stats';
import {
  firstRecorded,
  newestRecorded,
  stepStart,
  type Snapshot,
  USAGE_RANGES,
  usageHistory,
  type UsageRangeId,
  usageWindow,
} from './usage-history';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 2026-12-27, 09:37 UTC: within the hour, and within the day. */
const NOW = Date.UTC(2026, 11, 27, 9, 37);
const THIS_HOUR = Date.UTC(2026, 11, 27, 9);
const TODAY = Date.UTC(2026, 11, 27);

const snapshot = (hour: number, figures: Partial<AdminStats>): Snapshot => ({
  hour,
  stats: parseAdminStats(figures) as AdminStats,
});

describe('stepStart', () => {
  it.each(['hour', 'day'] as const)(
    'is where the %s of a time begins',
    (step) => {
      const length = step === 'hour' ? HOUR : DAY;
      expect(stepStart(TODAY, step)).toBe(TODAY);
      expect(stepStart(TODAY + length - 1, step)).toBe(TODAY);
      expect(stepStart(TODAY + length, step)).toBe(TODAY + length);
    }
  );
});

describe('usageWindow', () => {
  it.each<[UsageRangeId, number, number, number]>([
    ['24h', 24, HOUR, THIS_HOUR],
    ['48h', 48, HOUR, THIS_HOUR],
    ['7d', 168, HOUR, THIS_HOUR],
    ['30d', 30, DAY, TODAY],
    ['90d', 90, DAY, TODAY],
  ])('%s are %i points up to the running one', (id, points, step, last) => {
    const times = usageWindow(USAGE_RANGES[id], NOW);
    expect(times).toHaveLength(points);
    expect(times.at(-1)).toBe(last);
    expect(times[0]).toBe(last - (points - 1) * step);
  });
});

describe('usageHistory', () => {
  it('puts each hourly snapshot at its hour, a missing hour as null', () => {
    const { times, values } = usageHistory(
      [
        snapshot(THIS_HOUR, { online: 5 }),
        snapshot(THIS_HOUR - 2 * HOUR, { online: 3 }),
      ],
      USAGE_RANGES['24h'],
      NOW
    );
    expect(times).toHaveLength(24);
    expect(values.online.slice(-3)).toEqual([3, null, 5]);
    expect(values.playing.slice(-3)).toEqual([0, null, 0]);
    expect(values.online.slice(0, -3).every((v) => v === null)).toBe(true);
  });

  it("takes a day's highest value of each figure on its own", () => {
    const yesterday = TODAY - DAY;
    const { values } = usageHistory(
      [
        snapshot(yesterday, { online: 9, replaysToday: 0 }),
        snapshot(yesterday + 23 * HOUR, { online: 2, replaysToday: 40 }),
        snapshot(TODAY, { online: 1, replaysToday: 3 }),
      ],
      USAGE_RANGES['30d'],
      NOW
    );
    expect(values.online.slice(-3)).toEqual([null, 9, 1]);
    expect(values.replaysToday.slice(-3)).toEqual([null, 40, 3]);
  });

  it('leaves out what lies before the range', () => {
    const history = usageHistory(
      [snapshot(THIS_HOUR - 24 * HOUR, { online: 7 })],
      USAGE_RANGES['24h'],
      NOW
    );
    expect(history.values.online.every((value) => value === null)).toBe(true);
    expect(firstRecorded(history)).toBeNull();
    expect(newestRecorded(history)).toBeNull();
  });

  it('knows the first and the newest point with a snapshot', () => {
    const history = usageHistory(
      [
        snapshot(THIS_HOUR - 5 * HOUR, {}),
        snapshot(THIS_HOUR - 2 * HOUR, { online: 3 }),
      ],
      USAGE_RANGES['24h'],
      NOW
    );
    expect(firstRecorded(history)).toBe(18);
    expect(newestRecorded(history)).toBe(21);
  });
});
