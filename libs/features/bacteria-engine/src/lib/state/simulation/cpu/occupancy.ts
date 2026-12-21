import { clamp } from '../../geometry';
import type { Colony } from '../bacteria-simulation';
import { CpuGrid } from './cpu-grid';

/**
 * The occupancy of the CPU simulation, rebuilt at the start of each step:
 * who stands where, with what energy, how many of each colony per coarse
 * cell, and from that the way to the closest enemies and where a colony has
 * any near at all.
 */

/**
 * Rebuilds the occupancy grid, the energy snapshot and the coarse density
 * field from the current bacteria. Combat reads the snapshot rather than the
 * live values, which keeps a frame independent of the iteration order.
 */
export function buildGrid(grid: CpuGrid, colonies: readonly Colony[]): void {
  grid.owner.set(grid.baseOwner);

  const cells = grid.influenceWidth * grid.influenceHeight;
  grid.prepareColonyFields(colonies.length);
  grid.influenceTotal.fill(0);

  const { width, height, owner, energy, influence, influenceTotal } = grid;
  const { coarseColumn, coarseRow } = grid;
  for (let colonyIndex = 0; colonyIndex < colonies.length; colonyIndex++) {
    const offset = colonyIndex * cells;
    const {
      x: xs,
      y: ys,
      energy: energies,
      length,
    } = colonies[colonyIndex].cells;
    for (let i = 0; i < length; i++) {
      const x = clamp(xs[i], 0, width - 1);
      const y = clamp(ys[i], 0, height - 1);
      xs[i] = x;
      ys[i] = y;

      const index = y * width + x;
      owner[index] = colonyIndex;
      energy[index] = energies[i];

      const influenceIndex = coarseRow[y] + coarseColumn[x];
      influence[offset + influenceIndex]++;
      influenceTotal[influenceIndex]++;
    }
  }

  buildHuntField(grid, colonies.length);
}

/**
 * Turns the coarse density field into one hunting direction per coarse cell,
 * so the movement phase only has to look the answer up - and into where a
 * colony has enemies near at all, for the combat phase.
 */
export function buildHuntField(grid: CpuGrid, colonyCount: number): void {
  const columns = grid.influenceWidth;
  const rows = grid.influenceHeight;
  const cells = columns * rows;
  const { influence, influenceTotal, huntFieldX, huntFieldY, enemiesNear } =
    grid;
  // The enemies of each coarse cell, inside a border of none - the
  // neighbours off the grid count for nothing.
  const stride = columns + 2;
  const enemies = grid.enemiesAround;
  // Where nobody is around there is nothing to hunt and nobody to fight,
  // for any colony: most of an arena, and left at none.
  huntFieldX.fill(0);
  huntFieldY.fill(0);
  enemiesNear.fill(0);
  const crowded = crowdedCells(grid);
  const crowdedCount = grid.crowdedCount;
  for (let colony = 0; colony < colonyCount; colony++) {
    const offset = colony * cells;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < columns; cx++) {
        const index = cy * columns + cx;
        enemies[(cy + 1) * stride + cx + 1] =
          influenceTotal[index] - influence[offset + index];
      }
    }
    // The counts are whole numbers, so the sums come out exact in any
    // order - the same pull towards the enemies around as one neighbour
    // at a time.
    for (let i = 0; i < crowdedCount; i++) {
      const index = crowded[i];
      const cx = index % columns;
      const above = ((index - cx) / columns) * stride + cx;
      const here = above + stride;
      const below = here + stride;
      const dirX =
        enemies[above + 2] +
        enemies[here + 2] +
        enemies[below + 2] -
        (enemies[above] + enemies[here] + enemies[below]);
      const dirY =
        enemies[below] +
        enemies[below + 1] +
        enemies[below + 2] -
        (enemies[above] + enemies[above + 1] + enemies[above + 2]);
      const length = Math.sqrt(dirX * dirX + dirY * dirY);
      const cell = offset + index;
      huntFieldX[cell] = length > 0 ? dirX / length : 0;
      huntFieldY[cell] = length > 0 ? dirY / length : 0;
      // Counts, none below zero: any one of them makes the sum positive.
      enemiesNear[cell] =
        enemies[above] +
          enemies[above + 1] +
          enemies[above + 2] +
          enemies[here] +
          enemies[here + 1] +
          enemies[here + 2] +
          enemies[below] +
          enemies[below + 1] +
          enemies[below + 2] >
        0
          ? 1
          : 0;
    }
  }
}

/**
 * The coarse cells with a bacterium of any colony in them or in one of
 * the eight around - the first {@link crowdedCount} of the list.
 */
export function crowdedCells(grid: CpuGrid): Int32Array {
  const columns = grid.influenceWidth;
  const rows = grid.influenceHeight;
  const stride = columns + 2;
  const { influenceTotal, crowded } = grid;
  // The border of the hunt field's scratch stays at none.
  const totals = grid.enemiesAround;
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < columns; cx++) {
      totals[(cy + 1) * stride + cx + 1] = influenceTotal[cy * columns + cx];
    }
  }
  let count = 0;
  for (let cy = 0; cy < rows; cy++) {
    let above = cy * stride;
    let here = above + stride;
    let below = here + stride;
    for (let cx = 0; cx < columns; cx++, above++, here++, below++) {
      if (
        totals[above] +
          totals[above + 1] +
          totals[above + 2] +
          totals[here] +
          totals[here + 1] +
          totals[here + 2] +
          totals[below] +
          totals[below + 1] +
          totals[below + 2] >
        0
      ) {
        crowded[count++] = cy * columns + cx;
      }
    }
  }
  grid.crowdedCount = count;
  return crowded;
}
