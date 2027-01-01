import {
  BUILDERS,
  FrameStats,
  leafLimitOf,
  SideState,
  TreeStats,
  Variant,
  variantKey,
} from '@wolsok/feat-shared-bvh-lab';

/** One variant's numbers for the view on show. */
export interface VariantRow {
  /** `variantKey` */
  readonly key: string;
  readonly variant: Variant;
  readonly label: string;
  readonly leafLimit: number;
  readonly tree: TreeStats;
  readonly frame: FrameStats;
  /** of all rays of a pixel: a pass of the full light, or the simple one */
  readonly raysPerPixel: number;
  readonly allSteps: number;
  /** at most: steps times places per node, of which some are empty */
  readonly boxTests: number;
  readonly raysPerSecond: number | null;
  /** this row's average steps as a share of the highest, for its bar */
  readonly share: number;
}

interface Measured {
  readonly variant: Variant;
  readonly tree: TreeStats;
  readonly frame: FrameStats;
  readonly raysPerPixel: number;
  readonly allSteps: number;
  readonly raysPerSecond: number | null;
}

/**
 * The variants tried on one view. Steps depend on where the camera stands, so
 * rows of another view (or scene, or renderer) would compare nothing: a new
 * view starts over.
 */
export interface VariantHistory {
  readonly view: string;
  readonly measured: readonly Measured[];
}

export const EMPTY_HISTORY: VariantHistory = { view: '', measured: [] };

export function remember(
  history: VariantHistory,
  view: string,
  { variant, tree, frame, raysPerSecond, light }: SideState
): VariantHistory {
  if (!tree || !frame) {
    return history;
  }
  const key = variantKey(variant);
  const others = history.view === view ? history.measured : [];
  return {
    view,
    measured: [
      ...others.filter((row) => variantKey(row.variant) !== key),
      {
        variant,
        tree,
        frame,
        raysPerPixel: light?.raysPerPixel ?? frame.raysPerPixel,
        allSteps: light?.stepsPerPixel ?? frame.averageAllSteps,
        raysPerSecond: light ? light.raysPerSecond : raysPerSecond,
      },
    ],
  };
}

const builderIndex = ({ builder }: Variant): number =>
  BUILDERS.findIndex(({ id }) => id === builder);

/** The rows of `view`, by builder, then by boxes per node. */
export function rowsOf(
  history: VariantHistory,
  view: string
): readonly VariantRow[] {
  const measured = history.view === view ? history.measured : [];
  const highest = Math.max(...measured.map((row) => row.frame.averageSteps));
  return [...measured]
    .sort(
      (a, b) =>
        builderIndex(a.variant) - builderIndex(b.variant) ||
        a.variant.width - b.variant.width ||
        leafLimitOf(a.variant) - leafLimitOf(b.variant)
    )
    .map((row) => ({
      ...row,
      key: variantKey(row.variant),
      label: BUILDERS[builderIndex(row.variant)].label,
      leafLimit: leafLimitOf(row.variant),
      boxTests: row.frame.averageSteps * row.variant.width,
      share: row.frame.averageSteps / highest,
    }));
}
