import type { ArenaFixtures } from '../arena-fixtures';
import type { Colony } from '../bacteria-simulation';
import { WEAPON_EFFECTS } from '../evolution';
import { GameBalance } from '../game-balance';
import { anyCovers } from '../weapon-effects';
import { ZONE_CODE, ZONE_EFFECTS } from '../../levels/zones';
import { CpuGrid, EMPTY_CELL } from './cpu-grid';
import { NEIGHBOUR_X, NEIGHBOUR_Y, NEIGHBOURS } from './neighbours';
import { clearFeed, leaveFood } from './nutrients';
import { Capture, Death } from './removals';
import { WeaponHits } from './weapon-strikes';

/**
 * The fight of the CPU simulation: outnumbered bacteria lose energy, and at
 * none they change sides, are digested, or die of poison with no captor.
 */

/**
 * Applies nutrient gain, combat drain and regeneration to every bacterium and
 * collects the ones that ran out of energy.
 *
 * `attackFactor` scales the pressure each colony exerts - a boosted colony's
 * bacteria count for more than their energy alone. The ones an antibiotic
 * killed go into `deaths`.
 */
export function runCombat(
  grid: CpuGrid,
  colonies: readonly Colony[],
  hits: readonly WeaponHits[],
  attackFactor: Float32Array,
  deaths: Death[],
  balance: GameBalance,
  deltaTimeSec: number
): Capture[] {
  const {
    defenceFactor,
    frontlinePressure,
    combatDrainPerSec,
    energyRegenPerSec,
    overchargeDecayPerSec,
    maxEnergy,
    superChargedMaxEnergy,
  } = balance;

  const captures: Capture[] = [];
  const enemyStrength = new Float32Array(colonies.length);
  /** False while `enemyStrength` holds zeros only. */
  let strengthSet = false;
  const { width, height, owner, nutrientBonus, feed, neighbourOffsets } = grid;
  const energyAt = grid.energy;
  const zone = grid.hasZones ? grid.zone : null;
  const { coarseColumn, coarseRow, enemiesNear } = grid;
  const coarseCells = grid.influenceWidth * grid.influenceHeight;

  for (let colonyIndex = 0; colonyIndex < colonies.length; colonyIndex++) {
    const {
      x: xs,
      y: ys,
      energy: energies,
      length,
    } = colonies[colonyIndex].cells;
    // 1 for a plain colony: the pressure times 1 is the pressure, exactly.
    const { toughness, toxins, cryo } = hits[colonyIndex];
    const nearOffset = colonyIndex * coarseCells;
    for (let i = 0; i < length; i++) {
      const x = xs[i];
      const y = ys[i];
      const index = y * width + x;

      if (strengthSet) {
        enemyStrength.fill(0);
        strengthSet = false;
      }
      let enemy = 0;
      let own = 0;
      // Its neighbours count in a fight only: without an enemy among
      // them there is no pressure, whatever its own colony holds. They
      // lie in its coarse cell or the ones around it, which the density
      // field of this tick counted - so deep inside a colony, where most
      // bacteria are, none of them is looked at.
      const fights =
        enemiesNear[nearOffset + coarseRow[y] + coarseColumn[x]] === 1;
      // Away from the edges every neighbour is in the arena.
      const inner = x > 0 && y > 0 && x < width - 1 && y < height - 1;
      for (let k = 0; fights && k < NEIGHBOURS.length; k++) {
        let neighbourIndex: number;
        if (inner) {
          neighbourIndex = index + neighbourOffsets[k];
        } else {
          const nx = x + NEIGHBOUR_X[k];
          const ny = y + NEIGHBOUR_Y[k];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
            continue;
          }
          neighbourIndex = ny * width + nx;
        }
        const neighbour = owner[neighbourIndex];
        if (neighbour < 0) {
          continue;
        }
        const neighbourEnergy = energyAt[neighbourIndex];
        if (neighbour === colonyIndex) {
          own += neighbourEnergy;
        } else {
          const strength = neighbourEnergy * attackFactor[neighbour];
          enemy += strength;
          enemyStrength[neighbour] += strength;
          strengthSet = true;
        }
      }

      let energy = energies[i] + nutrientBonus[index] + feed[index];

      const antibiotic = zone !== null && zone[index] === ZONE_CODE.antibiotic;
      if (antibiotic) {
        energy -= ZONE_EFFECTS.antibioticDrainPerSec * deltaTimeSec;
      }
      // An enemy's toxin cloud drains like antibiotic ground, only harder.
      const toxic = toxins.length > 0 && anyCovers(toxins, x, y);
      if (toxic) {
        energy -= WEAPON_EFFECTS.toxinDrainPerSec * deltaTimeSec;
      }
      const poisoned = antibiotic || toxic;
      // Frozen by an enemy's cryo pulse, it does not recover either.
      const frozen = cryo.length > 0 && anyCovers(cryo, x, y);
      const pressure =
        enemy > 0 ? enemy + frontlinePressure - own * defenceFactor : 0;
      if (pressure > 0) {
        energy -= pressure * toughness * combatDrainPerSec * deltaTimeSec;
      } else if (energy < maxEnergy && !poisoned && !frozen) {
        energy = Math.min(maxEnergy, energy + energyRegenPerSec * deltaTimeSec);
      }

      if (energy > maxEnergy) {
        energy = Math.min(
          superChargedMaxEnergy,
          Math.max(maxEnergy, energy - overchargeDecayPerSec * deltaTimeSec)
        );
      }

      if (energy > 0) {
        energies[i] = energy;
        continue;
      }

      const winner = strongestEnemy(enemyStrength, colonyIndex);
      if (winner < 0 && poisoned) {
        // The antibiotic or the toxin killed it: lost, and nobody
        // captured it.
        colonies[colonyIndex].lost++;
        deaths.push({ x, y, victim: colonyIndex, victimIndex: i });
        continue;
      }
      if (winner < 0) {
        // Nothing around that could take over - stay alive on fumes.
        energies[i] = Math.min(maxEnergy, energyRegenPerSec * deltaTimeSec);
        continue;
      }
      colonies[colonyIndex].lost++;
      captures.push({
        x,
        y,
        victim: colonyIndex,
        victimIndex: i,
        winner,
      });
    }
  }

  return captures;
}

/**
 * Hands every killed bacterium to its killer, or digests it entirely, and
 * leaves energy behind on the cell either way.
 */
export function applyCaptures(
  grid: CpuGrid,
  colonies: readonly Colony[],
  captures: readonly Capture[],
  arena: ArenaFixtures,
  balance: GameBalance,
  random: () => number
): void {
  clearFeed(grid);
  if (captures.length === 0) {
    return;
  }
  const { captureEnergy, consumeChance } = balance;
  arena.events.captures += captures.length;

  for (const capture of captures) {
    const colony = colonies[capture.winner];
    const { x, y } = capture;
    const index = y * grid.width + x;
    colony.captured++;

    if (random() < consumeChance) {
      // Digested completely: the cell frees up and the carrying capacity of
      // the arena drops, so both sides can grow into the gap again.
      grid.owner[index] = EMPTY_CELL;
    } else {
      colony.cells.push(x, y, captureEnergy);
      grid.owner[index] = capture.winner;
    }

    leaveFood(grid, x, y, capture.winner, balance.feedEnergyPerCapture);
  }
}

/** Frees the cells of the bacteria that died without a captor. */
export function clearDeaths(grid: CpuGrid, deaths: readonly Death[]): void {
  for (const { x, y } of deaths) {
    grid.owner[y * grid.width + x] = EMPTY_CELL;
  }
}

/** Index of the enemy colony with the most energy around a cell, else -1. */
function strongestEnemy(enemyStrength: Float32Array, ownIndex: number): number {
  let winner = -1;
  let best = 0;
  for (let i = 0; i < enemyStrength.length; i++) {
    if (i === ownIndex) {
      continue;
    }
    if (enemyStrength[i] > best) {
      best = enemyStrength[i];
      winner = i;
    }
  }
  return winner;
}
