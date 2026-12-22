import type { Colony } from '../lib/state/simulation/bacteria-simulation';
import { Cells } from '../lib/state/simulation/cells';
import { PLAIN_TRAITS } from '../lib/state/simulation/game-balance';

/** A colony of these bacteria (full energy) for the cpu modules' specs. */
export function colonyOf(
  playerId: number,
  cells: readonly [number, number][],
  energy = 100
): Colony {
  return {
    playerId,
    color: [255, 0, 0, 255],
    cells: Cells.of(cells.map(([x, y]) => ({ x, y, energy }))),
    captured: 0,
    lost: 0,
    totalEnergy: cells.length * energy,
    pellets: 0,
    traits: PLAIN_TRAITS,
  };
}

/** Where a colony's bacteria stand, in order. */
export function placesOf(colony: Colony): [number, number][] {
  return colony.cells.toBacteria().map(({ x, y }) => [x, y]);
}

/** Hands out these draws in order, and fails on one more. */
export function drawsOf(draws: readonly number[]): {
  random: () => number;
  used: () => number;
} {
  let next = 0;
  return {
    random: () => {
      if (next >= draws.length) {
        throw new Error(`draw ${next + 1} of ${draws.length}`);
      }
      return draws[next++];
    },
    used: () => next,
  };
}
