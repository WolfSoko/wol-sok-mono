import {
  BUILDERS,
  BuilderId,
  FrameStats,
  LabState,
  TreeStats,
} from '@wolsok/feat-shared-bvh-lab';

/** One builder's numbers for the view on show. */
export interface VariantRow {
  readonly builder: BuilderId;
  readonly label: string;
  readonly tree: TreeStats;
  readonly frame: FrameStats;
  readonly raysPerSecond: number | null;
  /** this row's average steps as a share of the highest, for its bar */
  readonly share: number;
}

interface Measured {
  readonly tree: TreeStats;
  readonly frame: FrameStats;
  readonly raysPerSecond: number | null;
}

/**
 * The builders tried on one view. Steps depend on where the camera stands,
 * so rows of another view (or scene, or leaf limit) would compare nothing:
 * a new view starts over.
 */
export interface VariantHistory {
  readonly view: string;
  readonly measured: Readonly<Partial<Record<BuilderId, Measured>>>;
}

export const EMPTY_HISTORY: VariantHistory = { view: '', measured: {} };

export function remember(
  history: VariantHistory,
  view: string,
  builder: BuilderId,
  { tree, frame, raysPerSecond }: LabState
): VariantHistory {
  if (!tree || !frame) {
    return history;
  }
  const measured = history.view === view ? history.measured : {};
  return {
    view,
    measured: { ...measured, [builder]: { tree, frame, raysPerSecond } },
  };
}

/** The rows of `view` in the order of the builder list. */
export function rowsOf(
  history: VariantHistory,
  view: string
): readonly VariantRow[] {
  const measured = history.view === view ? history.measured : {};
  const highest = Math.max(
    ...Object.values(measured).map(({ frame }) => frame.averageSteps)
  );
  return BUILDERS.flatMap(({ id, label }) => {
    const row = measured[id];
    return row
      ? [
          {
            ...row,
            builder: id,
            label,
            share: row.frame.averageSteps / highest,
          },
        ]
      : [];
  });
}
