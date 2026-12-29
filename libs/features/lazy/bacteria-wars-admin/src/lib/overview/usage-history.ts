import type { AdminStats, Figure } from './admin-stats';

export const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** The figures the usage history shows, in the order of its charts. */
export const USAGE_FIGURES = [
  'online',
  'playing',
  'active24h',
  'matchesRunning',
  'replaysToday',
] as const satisfies readonly Figure[];

export type UsageFigure = (typeof USAGE_FIGURES)[number];

/** An hourly snapshot and the hour it is of, in ms since the epoch. */
export interface Snapshot {
  hour: number;
  stats: AdminStats;
}

/** A date range: how many points it has, and what one point stands for. */
export interface UsageRange {
  points: number;
  step: 'hour' | 'day';
}

/**
 * The date ranges on offer. The functions keep a snapshot 90 days, so there
 * is none beyond. A day is one point from 30 days on: thousands of hours do
 * not fit a chart, and "stored today" falls to 0 every midnight.
 */
export const USAGE_RANGES = {
  '24h': { points: 24, step: 'hour' },
  '48h': { points: 48, step: 'hour' },
  '7d': { points: 7 * 24, step: 'hour' },
  '30d': { points: 30, step: 'day' },
  '90d': { points: 90, step: 'day' },
} as const satisfies Record<string, UsageRange>;

export type UsageRangeId = keyof typeof USAGE_RANGES;

/**
 * The points of a range, oldest first: when each begins (UTC), and each
 * figure's value there - null where no snapshot is stored.
 */
export interface UsageHistory {
  times: readonly number[];
  values: Readonly<Record<UsageFigure, readonly (number | null)[]>>;
}

const STEP_MS = { hour: HOUR_MS, day: DAY_MS } as const;

/** When the hour or the UTC day a time falls on begins. */
export function stepStart(time: number, step: UsageRange['step']): number {
  return Math.floor(time / STEP_MS[step]) * STEP_MS[step];
}

/** When each point of the range begins; the last is the running hour or day. */
export function usageWindow(range: UsageRange, now: number): number[] {
  const step = STEP_MS[range.step];
  const last = stepStart(now, range.step);
  return Array.from(
    { length: range.points },
    (_, i) => last - (range.points - 1 - i) * step
  );
}

/**
 * The snapshots as the range's points: a day's point is each figure's highest
 * hourly value of that day.
 */
export function usageHistory(
  snapshots: readonly Snapshot[],
  range: UsageRange,
  now: number
): UsageHistory {
  const times = usageWindow(range, now);
  const step = STEP_MS[range.step];
  const values = Object.fromEntries(
    USAGE_FIGURES.map((figure) => [figure, times.map(() => null)])
  ) as Record<UsageFigure, (number | null)[]>;
  for (const { hour, stats } of snapshots) {
    const point = Math.floor((hour - times[0]) / step);
    if (point < 0 || point >= times.length) {
      continue;
    }
    for (const figure of USAGE_FIGURES) {
      const highest = values[figure][point] ?? 0;
      values[figure][point] = Math.max(highest, stats[figure]);
    }
  }
  return { times, values };
}

/** Whether a snapshot is stored for the point: it carries every figure. */
const isRecorded = (value: number | null) => value !== null;

/** The first point with a snapshot, or null without any. */
export function firstRecorded({ values }: UsageHistory): number | null {
  const point = values.online.findIndex(isRecorded);
  return point === -1 ? null : point;
}

/** The newest point with a snapshot, or null without any. */
export function newestRecorded({ values }: UsageHistory): number | null {
  const point = values.online.findLastIndex(isRecorded);
  return point === -1 ? null : point;
}
