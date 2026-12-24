import { clamp } from '../../geometry';
import { heatedAggression, ZONE_CODE, ZONE_EFFECTS } from '../../levels/zones';
import { Player } from '../../match/player.model';
import { Cells } from '../cells';
import { WEAPON_EFFECTS } from '../evolution';
import { GameBalance } from '../game-balance';
import { anyCovers } from '../weapon-effects';
import type { Colony } from './colony';
import { colonyIntent, paceSteps } from '../colony-rules';
import { CpuGrid, EMPTY_CELL } from './cpu-grid';
import { hasFreeNeighbour } from './free-cells';
import { NEIGHBOUR_X, NEIGHBOUR_Y, NEIGHBOURS } from './neighbours';
import { WeaponHits } from './weapon-strikes';

/**
 * Movement in the CPU simulation: every bacterium heads for its player's
 * crosshair, bent towards the enemies near.
 */

/**
 * Moves every bacterium towards its player's crosshair, biased towards nearby
 * enemies so the colonies actively seek each other out.
 *
 * A boosted colony moves faster and hunts harder for as long as the boost
 * lasts - that is the whole point of firing one.
 *
 * A bacterium with no free cell around stays put and draws no random
 * numbers: every way it could go - the first cell of its ray, the slides
 * and the random step - is one of its eight neighbours. Inside a colony
 * that is most of them, so the step costs little more than its fronts.
 * Whether a cell is free is asked on its turn, as the ones before it
 * may have moved away.
 */
export function move(
  grid: CpuGrid,
  colonies: readonly Colony[],
  order: readonly Colony[],
  targets: readonly (Player | null)[],
  hits: readonly WeaponHits[],
  paces: number[],
  balance: GameBalance,
  random: () => number,
  deltaTimeSec: number
): void {
  const { jitter } = balance;
  const cells = grid.influenceWidth * grid.influenceHeight;
  const { coarseColumn, coarseRow, huntFieldX, huntFieldY, width } = grid;
  const zones = grid.hasZones ? grid.zone : null;

  for (const colony of order) {
    const colonyIndex = colonies.indexOf(colony);
    const target = targets[colonyIndex];
    const intent = colonyIntent(target, balance, deltaTimeSec, colony.traits);
    if (target == null || intent == null) {
      continue;
    }
    const { cryo } = hits[colonyIndex];
    const huntOffset = colonyIndex * cells;
    const { x: targetX, y: targetY } = target;
    const { aggression } = intent;
    const maxStep = paceSteps(intent, paces, colonyIndex);

    const bacteria = colony.cells;
    const { x: xs, y: ys, length: count } = bacteria;
    for (let i = 0; i < count; i++) {
      const x = xs[i];
      const y = ys[i];
      if (!hasFreeNeighbour(grid, x, y)) {
        continue;
      }
      const zone = zones === null ? 0 : zones[y * width + x];
      if (zone === ZONE_CODE.ice && random() < ZONE_EFFECTS.iceStayChance) {
        continue;
      }
      // Frozen by an enemy's cryo pulse, it all but sits the step out.
      if (
        cryo.length > 0 &&
        anyCovers(cryo, x, y) &&
        random() < WEAPON_EFFECTS.cryoStayChance
      ) {
        continue;
      }
      const hunt =
        zone === ZONE_CODE.heat ? heatedAggression(aggression) : aggression;
      let dirX = targetX - x;
      let dirY = targetY - y;
      const length = Math.sqrt(dirX * dirX + dirY * dirY);
      if (length > 0) {
        dirX /= length;
        dirY /= length;
      }

      const huntCell = huntOffset + coarseRow[y] + coarseColumn[x];
      let huntX = huntFieldX[huntCell];
      let huntY = huntFieldY[huntCell];
      // The hunt never drags a colony back against its crosshair: the
      // part of it that points away from the crosshair is dropped, so a
      // colony can always run - it only bends sideways towards the enemy.
      const back = huntX * dirX + huntY * dirY;
      if (back < 0) {
        huntX -= back * dirX;
        huntY -= back * dirY;
      }
      if (huntX !== 0 || huntY !== 0) {
        dirX = dirX * (1 - hunt) + huntX * hunt;
        dirY = dirY * (1 - hunt) + huntY * hunt;
      }

      dirX += (random() - 0.5) * jitter;
      dirY += (random() - 0.5) * jitter;

      const blended = Math.sqrt(dirX * dirX + dirY * dirY);
      if (blended === 0) {
        continue;
      }
      tryMove(
        grid,
        random,
        bacteria,
        i,
        colonyIndex,
        dirX / blended,
        dirY / blended,
        maxStep
      );
    }
  }
}

/**
 * Moves a bacterium as far along `dir` as it can get.
 *
 * The ray is walked outwards cell by cell and stops at the first blocked one.
 * Jumping straight to the furthest cell would let a bacterium tunnel through a
 * wall whenever a long frame makes `maxStep` exceed the wall thickness.
 */
export function tryMove(
  grid: CpuGrid,
  random: () => number,
  cells: Cells,
  i: number,
  colonyIndex: number,
  dirX: number,
  dirY: number,
  maxStep: number
): boolean {
  const { width, height, owner } = grid;
  const x = cells.x[i];
  const y = cells.y[i];
  let reachedX = 0;
  let reachedY = 0;
  for (let step = 1; step <= maxStep; step++) {
    const dx = Math.round(dirX * step);
    const dy = Math.round(dirY * step);
    if (dx === reachedX && dy === reachedY) {
      continue;
    }
    // Stops at the edge of the arena, a wall or a bacterium.
    const toX = x + dx;
    const toY = y + dy;
    if (
      toX < 0 ||
      toY < 0 ||
      toX >= width ||
      toY >= height ||
      owner[toY * width + toX] !== EMPTY_CELL
    ) {
      break;
    }
    reachedX = dx;
    reachedY = dy;
  }
  if (occupy(grid, cells, i, x, y, colonyIndex, reachedX, reachedY)) {
    return true;
  }
  // Blocked head on - slide along the wall instead of piling up in front
  // of it, along x or y first by a coin toss.
  const slideX = Math.sign(dirX);
  const slideY = Math.sign(dirY);
  if (
    random() < 0.5
      ? occupy(grid, cells, i, x, y, colonyIndex, slideX, 0) ||
        occupy(grid, cells, i, x, y, colonyIndex, 0, slideY)
      : occupy(grid, cells, i, x, y, colonyIndex, 0, slideY) ||
        occupy(grid, cells, i, x, y, colonyIndex, slideX, 0)
  ) {
    return true;
  }
  const neighbour = Math.floor(random() * NEIGHBOURS.length);
  return occupy(
    grid,
    cells,
    i,
    x,
    y,
    colonyIndex,
    NEIGHBOUR_X[neighbour],
    NEIGHBOUR_Y[neighbour]
  );
}

/** Moves bacterium `i`, on cell (x, y), by the offset if that cell is free. */
export function occupy(
  grid: CpuGrid,
  cells: Cells,
  i: number,
  x: number,
  y: number,
  colonyIndex: number,
  dx: number,
  dy: number
): boolean {
  if (dx === 0 && dy === 0) {
    return false;
  }
  const { width, owner } = grid;
  const toX = clamp(x + dx, 0, width - 1);
  const toY = clamp(y + dy, 0, grid.height - 1);
  if (toX === x && toY === y) {
    return false;
  }
  const to = toY * width + toX;
  if (owner[to] !== EMPTY_CELL) {
    return false;
  }
  const from = y * width + x;
  owner[from] = EMPTY_CELL;
  owner[to] = colonyIndex;
  cells.x[i] = toX;
  cells.y[i] = toY;
  return true;
}
