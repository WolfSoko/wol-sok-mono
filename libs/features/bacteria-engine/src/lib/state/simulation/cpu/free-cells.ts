import { CpuGrid, EMPTY_CELL } from './cpu-grid';
import { NEIGHBOUR_X, NEIGHBOUR_Y, NEIGHBOURS } from './neighbours';

/**
 * Whether there is room round a bacterium: what division and movement both
 * ask before they draw anything.
 */

/**
 * Index of the first free cell round (x, y), looking from neighbour
 * `start` on - -1 when the arena's edge, walls and bacteria fill all
 * eight.
 */
export function freeNeighbour(
  grid: CpuGrid,
  x: number,
  y: number,
  start: number
): number {
  const { width, height, owner, neighbourOffsets } = grid;
  const index = y * width + x;
  // Away from the edges every neighbour is in the arena.
  const inner = x > 0 && y > 0 && x < width - 1 && y < height - 1;
  for (let k = 0; k < NEIGHBOURS.length; k++) {
    const neighbour = (start + k) % NEIGHBOURS.length;
    let neighbourIndex: number;
    if (inner) {
      neighbourIndex = index + neighbourOffsets[neighbour];
    } else {
      const nx = x + NEIGHBOUR_X[neighbour];
      const ny = y + NEIGHBOUR_Y[neighbour];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
        continue;
      }
      neighbourIndex = ny * width + nx;
    }
    if (owner[neighbourIndex] === EMPTY_CELL) {
      return neighbourIndex;
    }
  }
  return -1;
}

/** True when the arena's edge, walls and bacteria do not fill all eight. */
export function hasFreeNeighbour(grid: CpuGrid, x: number, y: number): boolean {
  const { width, owner } = grid;
  if (x > 0 && y > 0 && x < width - 1 && y < grid.height - 1) {
    // Away from the edges the eight are read as they lie - what most
    // bacteria, packed in, are asked and no more.
    const index = y * width + x;
    const up = index - width;
    const down = index + width;
    return (
      owner[up - 1] === EMPTY_CELL ||
      owner[up] === EMPTY_CELL ||
      owner[up + 1] === EMPTY_CELL ||
      owner[index - 1] === EMPTY_CELL ||
      owner[index + 1] === EMPTY_CELL ||
      owner[down - 1] === EMPTY_CELL ||
      owner[down] === EMPTY_CELL ||
      owner[down + 1] === EMPTY_CELL
    );
  }
  return freeNeighbour(grid, x, y, 0) >= 0;
}
