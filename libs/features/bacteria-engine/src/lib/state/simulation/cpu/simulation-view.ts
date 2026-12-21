import { Point } from '../../geometry';
import { ZONE_CODE } from '../../levels/zones';
import type { Colony } from '../bacteria-simulation';
import { BlockCounts, ColonyLayer, ColonySummary } from '../simulation';
import { CpuGrid } from './cpu-grid';

/**
 * What the renderer, the HUD and the bots read of the CPU simulation: plain
 * functions of its grid and colonies, which they never change.
 */

/** Count, energy, score and centre of mass of every colony. */
export function summarize(
  grid: CpuGrid,
  colonies: readonly Colony[]
): ColonySummary[] {
  const { hasHill, zone, width } = grid;
  return colonies.map((colony) => {
    let sumX = 0;
    let sumY = 0;
    let onHill = 0;
    const { x, y, length: count } = colony.cells;
    for (let i = 0; i < count; i++) {
      sumX += x[i];
      sumY += y[i];
      if (hasHill && zone[y[i] * width + x[i]] === ZONE_CODE.hill) {
        onHill++;
      }
    }
    return {
      playerId: colony.playerId,
      color: colony.color,
      count,
      captured: colony.captured,
      lost: colony.lost,
      totalEnergy: colony.totalEnergy,
      center: count > 0 ? { x: sumX / count, y: sumY / count } : null,
      onHill,
      pellets: colony.pellets,
    };
  });
}

/** Every colony's bacteria as a layer to paint, with its boost's target. */
export function colonyLayers(
  colonies: readonly Colony[],
  boosts: ReadonlyMap<number, Point>
): ColonyLayer[] {
  return colonies.map((colony) => ({
    kind: 'cells',
    color: colony.color,
    cells: colony.cells,
    boostTarget: boosts.get(colony.playerId) ?? null,
  }));
}

/**
 * Counts the bacteria into the grid's coarse cells, as big as the GPU
 * simulation's blocks, stamped with the tick they were taken after. It walks
 * every bacterium: the simulation caches the answer for the tick.
 */
export function countBlocks(
  grid: CpuGrid,
  colonies: readonly Colony[],
  cellSize: number,
  tick: number
): BlockCounts {
  const blocksX = grid.influenceWidth;
  const blocksY = grid.influenceHeight;
  const counts = colonies.map((colony) => {
    const blocks = new Uint32Array(blocksX * blocksY);
    const { x, y, length } = colony.cells;
    for (let i = 0; i < length; i++) {
      blocks[
        Math.floor(y[i] / cellSize) * blocksX + Math.floor(x[i] / cellSize)
      ]++;
    }
    return blocks;
  });
  return { blocksX, blocksY, cellSize, counts, tick };
}

/** The bacterium of another colony closest to a point, null without one. */
export function nearestEnemy(
  colonies: readonly Colony[],
  playerId: number,
  from: Point
): Point | null {
  let nearest: Point | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const colony of colonies) {
    if (colony.playerId === playerId) {
      continue;
    }
    const { x, y, length } = colony.cells;
    for (let i = 0; i < length; i++) {
      const dx = x[i] - from.x;
      const dy = y[i] - from.y;
      const squared = dx * dx + dy * dy;
      if (squared < nearestDistance) {
        nearestDistance = squared;
        nearest = { x: x[i], y: y[i] };
      }
    }
  }
  return nearest;
}
