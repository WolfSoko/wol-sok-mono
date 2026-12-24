import { colonyCapacity, GameBalance } from '../game-balance';
import { ZONE_CODE, ZONE_EFFECTS } from '../../levels/zones';
import type { Colony } from './colony';
import { divideChanceOf } from '../colony-rules';
import { CpuGrid } from './cpu-grid';
import { freeNeighbour } from './free-cells';
import { NEIGHBOURS } from './neighbours';
import { effectDivideFactor, WeaponHits } from './weapon-strikes';

/** Division in the CPU simulation: well fed bacteria clone themselves. */

/**
 * Lets well fed bacteria clone themselves into a free neighbouring cell until
 * the arena reaches its carrying capacity.
 */
export function divide(
  grid: CpuGrid,
  colonies: readonly Colony[],
  order: readonly Colony[],
  hits: readonly WeaponHits[],
  balance: GameBalance,
  random: () => number,
  deltaTimeSec: number
): void {
  const { divideEnergyThreshold, parentEnergyShare } = balance;
  const capacity = colonyCapacity(balance, colonies.length);
  const { width, owner, hasZones, zone } = grid;

  for (const colony of order) {
    const colonyIndex = colonies.indexOf(colony);
    const chance = divideChanceOf(balance, colony.traits, deltaTimeSec);
    const { blooms, cryo } = hits[colonyIndex];
    const cells = colony.cells;
    let count = cells.length;
    const parents = count;
    for (let i = 0; i < parents && count < capacity; i++) {
      // Read afresh: a child pushed may have grown the columns.
      const energy = cells.energy[i];
      if (energy < divideEnergyThreshold) {
        continue;
      }
      const x = cells.x[i];
      const y = cells.y[i];
      const onAgar = hasZones && zone[y * width + x] === ZONE_CODE.agar;
      const groundChance = onAgar
        ? chance * ZONE_EFFECTS.agarDivideFactor
        : chance;
      if (
        random() >=
        (blooms.length > 0 || cryo.length > 0
          ? groundChance * effectDivideFactor(x, y, blooms, cryo)
          : groundChance)
      ) {
        continue;
      }
      const cell = findFreeNeighbour(grid, x, y, random);
      if (cell < 0) {
        continue;
      }
      const childEnergy = energy * (1 - parentEnergyShare);
      cells.energy[i] = energy * parentEnergyShare;
      owner[cell] = colonyIndex;
      cells.push(cell % width, Math.floor(cell / width), childEnergy);
      count++;
    }
  }
}

/** Index of a random free neighbouring cell, or -1 when there is none. */
export function findFreeNeighbour(
  grid: CpuGrid,
  x: number,
  y: number,
  random: () => number
): number {
  return freeNeighbour(grid, x, y, Math.floor(random() * NEIGHBOURS.length));
}
