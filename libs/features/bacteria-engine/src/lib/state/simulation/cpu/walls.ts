import { mapZones, stampZones } from '../../levels/zones';
import { stampRect } from '../../levels/maps';
import { escapeReach } from '../arena-size';
import type { ArenaFixtures } from '../arena-fixtures';
import type { Colony } from '../bacteria-simulation';
import { CpuGrid, EMPTY_CELL, WALL_CELL } from './cpu-grid';
import { compact, Removal } from './removals';

/**
 * The walls of the CPU simulation: the map's static ones and zones stamped
 * into the grid, the gates and sliding walls on top of them, and the
 * bacteria a moving wall pushes out or crushes.
 */

/**
 * Rebuilds the pristine grid: the zones, the static walls and whatever
 * moving wall blocks at `elapsedSec`. Clears the arena's walls while the
 * grid has no size yet.
 */
export function stampWalls(
  grid: CpuGrid,
  arena: ArenaFixtures,
  elapsedSec: number
): void {
  const { width, height } = grid;
  if (width === 0 || height === 0) {
    arena.clearWalls();
    return;
  }
  grid.staticOwner.fill(EMPTY_CELL);
  grid.zone.fill(0);
  const zones = mapZones(arena.map, width, height);
  stampZones(grid.zone, width, height, zones);
  grid.hasZones = zones.length > 0;
  grid.hasHill = zones.some(({ kind }) => kind === 'hill');
  for (const wall of arena.map.createWalls(width, height)) {
    stampRect(grid.staticOwner, width, height, wall, WALL_CELL);
  }
  arena.startWalls(width, height, elapsedSec);
  stampDynamicWalls(grid, arena);
}

/** The static walls plus whatever moving wall blocks right now. */
export function stampDynamicWalls(grid: CpuGrid, arena: ArenaFixtures): void {
  const { width, height, baseOwner } = grid;
  baseOwner.set(grid.staticOwner);
  for (const wall of arena.dynamicWalls) {
    if (wall.solid) {
      stampRect(baseOwner, width, height, wall, WALL_CELL);
    }
  }
}

/**
 * Moves the gates and sliding walls on to the current match time. Bacteria
 * a wall now covers are pushed into the nearest free cell, and crushed when
 * there is none - so a gate is worth getting out of before it closes.
 */
export function advanceDynamicWalls(
  grid: CpuGrid,
  colonies: readonly Colony[],
  arena: ArenaFixtures,
  elapsedSec: number
): void {
  if (!arena.advanceWalls(grid.width, grid.height, elapsedSec)) {
    return;
  }
  stampDynamicWalls(grid, arena);
  evictFromWalls(grid, colonies, arena);
}

/**
 * Pushes bacteria out of the cells a wall has just moved into, counting the
 * ones crushed for want of room in their colony's `lost` and the arena's
 * events. Most moves catch nobody, so the occupancy needed to find free
 * cells is only built once someone is trapped.
 */
export function evictFromWalls(
  grid: CpuGrid,
  colonies: readonly Colony[],
  arena: ArenaFixtures
): void {
  const { width, owner, baseOwner } = grid;
  // The trapped bacteria by colony and index, in order.
  const trapped: Removal[] = [];
  colonies.forEach((colony, victim) => {
    const { x, y, length } = colony.cells;
    for (let i = 0; i < length; i++) {
      if (baseOwner[y[i] * width + x[i]] === WALL_CELL) {
        trapped.push({ victim, victimIndex: i });
      }
    }
  });
  if (trapped.length === 0) {
    return;
  }

  owner.set(baseOwner);
  colonies.forEach((colony, colonyIndex) => {
    const { x, y, length } = colony.cells;
    for (let i = 0; i < length; i++) {
      const index = y[i] * width + x[i];
      if (owner[index] !== WALL_CELL) {
        owner[index] = colonyIndex;
      }
    }
  });

  const reach = escapeReach(width, arena.map.size);
  const crushed: Removal[] = [];
  for (const removal of trapped) {
    const { victim, victimIndex: i } = removal;
    const cells = colonies[victim].cells;
    const cell = findEscape(grid, cells.x[i], cells.y[i], reach);
    if (cell < 0) {
      crushed.push(removal);
      colonies[victim].lost++;
      continue;
    }
    cells.x[i] = cell % width;
    cells.y[i] = Math.floor(cell / width);
    owner[cell] = victim;
  }
  arena.events.crushed += crushed.length;
  compact(colonies, crushed);
}

/**
 * The index of the closest free cell of the grid's occupancy within `reach`
 * rings round (x, y), or -1 when it is all packed.
 */
export function findEscape(
  grid: CpuGrid,
  x: number,
  y: number,
  reach: number
): number {
  const { width, height, owner } = grid;
  for (let radius = 1; radius <= reach; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) {
          continue;
        }
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
          continue;
        }
        const index = ny * width + nx;
        if (owner[index] === EMPTY_CELL) {
          return index;
        }
      }
    }
  }
  return -1;
}
