import type { ArenaFixtures } from '../arena-fixtures';
import type { Colony } from '../bacteria-simulation';
import { GameBalance } from '../game-balance';
import { CpuGrid } from './cpu-grid';
import { NEIGHBOUR_X, NEIGHBOUR_Y, NEIGHBOURS } from './neighbours';

/**
 * The energy the CPU simulation hands out beside regeneration: the pellets'
 * bonus to whoever stands on them, and the food a kill leaves behind.
 */

/**
 * Lets every bacterium standing on a pellet drain it, and respawns pellets
 * that have been emptied.
 */
export function updateNutrients(
  grid: CpuGrid,
  colonies: readonly Colony[],
  arena: ArenaFixtures,
  balance: GameBalance,
  deltaTimeSec: number
): void {
  const nutrients = arena.pellets.nutrients;
  clearNutrientBonus(grid, nutrients.length);
  const { nutrientRadius, nutrientDrainPerSec } = balance;
  const gain = nutrientDrainPerSec * deltaTimeSec;
  if (grid.eaters.length !== colonies.length) {
    grid.eaters = new Int32Array(colonies.length);
  }
  const eaters = grid.eaters;
  // Taken after clearNutrientBonus, which may have grown the boxes.
  const { width, height, owner, nutrientBonus, bonusBoxes } = grid;

  for (let n = 0; n < nutrients.length; n++) {
    const nutrient = nutrients[n];
    if (nutrient.amount <= 0) {
      arena.pellets.tickEmpty(n, deltaTimeSec);
      continue;
    }

    const xMin = Math.max(nutrient.x - nutrientRadius, 0);
    const xMax = Math.min(nutrient.x + nutrientRadius, width - 1);
    const yMin = Math.max(nutrient.y - nutrientRadius, 0);
    const yMax = Math.min(nutrient.y + nutrientRadius, height - 1);
    const box = 4 * grid.bonusBoxCount++;
    bonusBoxes[box] = xMin;
    bonusBoxes[box + 1] = xMax;
    bonusBoxes[box + 2] = yMin;
    bonusBoxes[box + 3] = yMax;

    eaters.fill(0);
    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        const index = y * width + x;
        if (owner[index] < 0) {
          continue;
        }
        nutrientBonus[index] += gain;
        eaters[owner[index]]++;
      }
    }

    const eaten = arena.pellets.drain(n, eaters, gain);
    if (eaten !== null) {
      arena.events.pelletsEaten++;
      if (eaten.by !== null) {
        colonies[eaten.by].pellets++;
      }
    }
  }
}

/**
 * Takes back what the pellets handed out last frame: only the boxes round
 * them held any - a handful of cells of an arena.
 */
export function clearNutrientBonus(grid: CpuGrid, pelletCount: number): void {
  const { nutrientBonus, bonusBoxes, width } = grid;
  for (let box = 0; box < grid.bonusBoxCount; box++) {
    const xMin = bonusBoxes[box * 4];
    const xMax = bonusBoxes[box * 4 + 1];
    const yMax = bonusBoxes[box * 4 + 3];
    for (let y = bonusBoxes[box * 4 + 2]; y <= yMax; y++) {
      nutrientBonus.fill(0, y * width + xMin, y * width + xMax + 1);
    }
  }
  grid.bonusBoxCount = 0;
  if (bonusBoxes.length < pelletCount * 4) {
    grid.bonusBoxes = new Int32Array(pelletCount * 4);
  }
}

/**
 * The food a kill leaves behind, which fuels a breakthrough: on its cell,
 * and on the cells of the winning colony around it.
 */
export function leaveFood(
  grid: CpuGrid,
  x: number,
  y: number,
  winner: number,
  feedEnergyPerCapture: number
): void {
  const { width, height, owner, feed, fedCells } = grid;
  feed[y * width + x] += feedEnergyPerCapture;
  fedCells.push(y * width + x);
  for (let k = 0; k < NEIGHBOURS.length; k++) {
    const nx = x + NEIGHBOUR_X[k];
    const ny = y + NEIGHBOUR_Y[k];
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
      continue;
    }
    const neighbourIndex = ny * width + nx;
    if (owner[neighbourIndex] === winner) {
      feed[neighbourIndex] += feedEnergyPerCapture;
      fedCells.push(neighbourIndex);
    }
  }
}

/**
 * Takes back the food of the last frame's kills, which combat ate: only
 * their cells and the ones around them held any.
 */
export function clearFeed(grid: CpuGrid): void {
  const { feed, fedCells } = grid;
  for (let i = 0; i < fedCells.length; i++) {
    feed[fedCells[i]] = 0;
  }
  fedCells.length = 0;
}
