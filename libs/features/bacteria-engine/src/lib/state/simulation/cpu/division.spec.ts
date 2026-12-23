import { colonyOf, drawsOf } from '../../../../testing/cpu-colonies';
import { ZONE_CODE } from '../../levels/zones';
import { WEAPON_EFFECTS } from '../evolution';
import { GameBalance, gameBalance } from '../game-balance';
import type { Colony } from './colony';
import { CpuGrid } from './cpu-grid';
import { divide } from './division';
import { buildGrid } from './occupancy';
import { weaponHits } from './weapon-strikes';

const SIZE = 12;

function divideOnce(
  colony: Colony,
  draws: number[],
  options: {
    balance?: Partial<GameBalance>;
    prepare?: (grid: CpuGrid) => void;
    bloom?: boolean;
    freeze?: boolean;
  } = {}
) {
  const balance = { ...gameBalance, ...options.balance };
  const grid = new CpuGrid();
  grid.resize(SIZE, SIZE, 4);
  options.prepare?.(grid);
  buildGrid(grid, [colony]);
  const over = { x: 5, y: 5, radius: 2, remainingSec: 1, durationSec: 1 };
  const effects = [
    ...(options.bloom
      ? [{ weapon: 'agar-bloom' as const, owner: colony.playerId, ...over }]
      : []),
    // An enemy's pulse: owned by a seat that is not the colony's.
    ...(options.freeze
      ? [{ weapon: 'cryo-pulse' as const, owner: colony.playerId + 1, ...over }]
      : []),
  ];
  const hits = weaponHits([colony], effects, []);
  const { random, used } = drawsOf(draws);
  divide(grid, [colony], [colony], hits, balance, random, 1);
  return { grid, used: used() };
}

describe('divide', () => {
  it('clones a well fed bacterium into a free cell, sharing its energy', () => {
    const red = colonyOf(0, [[5, 5]], 1);

    // Draw 0 passes the chance, 0.5 starts the search at neighbour 4: (6, 5).
    const { grid, used } = divideOnce(red, [0, 0.5]);

    expect(used).toBe(2);
    expect(red.cells.toBacteria()).toEqual([
      { x: 5, y: 5, energy: gameBalance.parentEnergyShare },
      { x: 6, y: 5, energy: 1 - gameBalance.parentEnergyShare },
    ]);
    expect(grid.owner[5 * SIZE + 6]).toBe(0);
  });

  it('draws nothing for a bacterium below the threshold', () => {
    const red = colonyOf(0, [[5, 5]], gameBalance.divideEnergyThreshold / 2);

    expect(divideOnce(red, []).used).toBe(0);
    expect(red.cells.length).toBe(1);
  });

  it('draws nothing once the colony has its share of the arena', () => {
    const red = colonyOf(0, [[5, 5]], 1);

    divideOnce(red, [], { balance: { maxBacteriaPerPlayer: 1 } });

    expect(red.cells.length).toBe(1);
  });

  it('doubles the chance on agar', () => {
    const balance = { divideChancePerSec: 0.3 };
    const plain = colonyOf(0, [[5, 5]], 1);
    const onAgar = colonyOf(0, [[5, 5]], 1);

    // Just under twice the plain chance of 0.3.
    divideOnce(plain, [0.59], { balance });
    divideOnce(onAgar, [0.59, 0], {
      balance,
      prepare: (grid) => {
        grid.hasZones = true;
        grid.zone[5 * SIZE + 5] = ZONE_CODE.agar;
      },
    });

    expect(plain.cells.length).toBe(1);
    expect(onAgar.cells.length).toBe(2);
  });

  it('lets an own bloom raise the chance', () => {
    const balance = { divideChancePerSec: 0.3 };
    const draw = 0.3 * WEAPON_EFFECTS.agarBloomDivideFactor - 0.01;
    const red = colonyOf(0, [[5, 5]], 1);

    divideOnce(red, [draw, 0], { balance, bloom: true });

    expect(red.cells.length).toBe(2);
  });

  it('lets an enemy freeze lower the chance', () => {
    const balance = { divideChancePerSec: 0.3 };
    const draw = 0.3 * WEAPON_EFFECTS.cryoDivideFactor + 0.01;
    const plain = colonyOf(0, [[5, 5]], 1);
    const frozen = colonyOf(0, [[5, 5]], 1);

    divideOnce(plain, [draw, 0], { balance });
    divideOnce(frozen, [draw], { balance, freeze: true });

    expect(plain.cells.length).toBe(2);
    expect(frozen.cells.length).toBe(1);
  });
});
