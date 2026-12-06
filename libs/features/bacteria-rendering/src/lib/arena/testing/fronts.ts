import type { BlockCounts } from '@wolsok/feat-shared-bacteria-engine';
import type { BlockSource } from '../paced-block-source';

/** The arena the fronts' specs play on, in blocks, and a block's cells. */
export const FRONT_ARENA = { blocksX: 5, blocksY: 3, cellSize: 8 } as const;

/** The block in the middle, where the two colonies meet. */
export const MIDDLE = { bx: 2, by: 1 } as const;

/** Bacteria each colony holds in a block of its own side. */
const HELD = 20;

/**
 * Two colonies side by side: the first holds the columns left of the
 * middle, the second those right of it, and they share the middle column -
 * `first` and `second` bacteria in each of its blocks - counted after
 * `tick`.
 */
export function sideBySide(
  first: number,
  second: number,
  blocksX: number = FRONT_ARENA.blocksX,
  tick = 0
): BlockCounts {
  const { blocksY, cellSize } = FRONT_ARENA;
  const counts = [
    new Uint32Array(blocksX * blocksY),
    new Uint32Array(blocksX * blocksY),
  ];
  const middle = Math.floor(blocksX / 2);
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const block = by * blocksX + bx;
      if (bx < middle) {
        counts[0][block] = HELD;
      } else if (bx > middle) {
        counts[1][block] = HELD;
      } else {
        counts[0][block] = first;
        counts[1][block] = second;
      }
    }
  }
  return { blocksX, blocksY, cellSize, counts, tick };
}

/**
 * One war's block counts, handed on as a simulation does: the same source
 * frame after frame - another source is another match. `showing` sets the
 * counts it hands on next.
 */
export function aWar(): BlockSource & {
  showing(counts: BlockCounts | null): BlockSource;
} {
  let current: BlockCounts | null = null;
  const war = {
    blockCounts: () => current,
    showing(counts: BlockCounts | null) {
      current = counts;
      return war;
    },
  };
  return war;
}
