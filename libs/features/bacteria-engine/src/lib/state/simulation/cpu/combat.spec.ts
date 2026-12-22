import { colonyOf, placesOf } from '../../../../testing/cpu-colonies';
import { ZONE_CODE } from '../../levels/zones';
import { ArenaFixtures } from '../arena-fixtures';
import type { Colony } from '../bacteria-simulation';
import { GameBalance, gameBalance } from '../game-balance';
import { applyCaptures, clearDeaths, runCombat } from './combat';
import { CpuGrid, EMPTY_CELL } from './cpu-grid';
import { buildGrid } from './occupancy';
import { Capture, compact, Death } from './removals';
import { strikePhages, WeaponHits, weaponHits } from './weapon-strikes';

const SIZE = 12;

/** Hands out these draws in order, and fails on one more. */
function drawsOf(draws: readonly number[]): {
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

/** A toxin cloud or cryo pulse of colony 1 over (5, 5). */
function hitsOf(weapon: 'toxin-bomb' | 'cryo-pulse', colonies: Colony[]) {
  return weaponHits(
    colonies,
    [
      {
        weapon,
        owner: 1,
        x: 5,
        y: 5,
        radius: 2,
        remainingSec: 1,
        durationSec: 1,
      },
    ],
    []
  );
}
const DT = 0.1;
const balance: GameBalance = gameBalance;

function noHits(count: number): readonly WeaponHits[] {
  return weaponHits(
    Array.from({ length: count }, (_, i) => colonyOf(i, [])),
    [],
    []
  );
}

function fight(
  colonies: Colony[],
  attack = colonies.map(() => 1),
  prepare: (grid: CpuGrid) => void = () => undefined,
  hits: readonly WeaponHits[] = noHits(colonies.length)
) {
  const grid = new CpuGrid();
  grid.resize(SIZE, SIZE, 4);
  prepare(grid);
  buildGrid(grid, colonies);
  const deaths: Death[] = [];
  const captures = runCombat(
    grid,
    colonies,
    hits,
    Float32Array.from(attack),
    deaths,
    balance,
    DT
  );
  return { grid, deaths, captures };
}

describe('runCombat', () => {
  it('lets a bacterium nobody attacks regenerate, up to full energy', () => {
    const red = colonyOf(0, [[5, 5]], 0.5);

    fight([red]);

    expect(red.cells.energy[0]).toBeCloseTo(
      0.5 + balance.energyRegenPerSec * DT
    );
  });

  it('bleeds an overcharge away, down to full energy at the least', () => {
    const red = colonyOf(0, [[5, 5]], 1.5);

    fight([red]);

    expect(red.cells.energy[0]).toBeCloseTo(
      1.5 - balance.overchargeDecayPerSec * DT
    );
  });

  it('drains a bacterium by the pressure of the enemies around it', () => {
    const red = colonyOf(0, [[5, 5]], 1);
    const blue = colonyOf(1, [[6, 5]], 1);

    fight([red, blue]);

    const pressure = 1 + balance.frontlinePressure;
    expect(red.cells.energy[0]).toBeCloseTo(
      1 - pressure * balance.combatDrainPerSec * DT
    );
  });

  it('lets its own neighbours hold the pressure off', () => {
    const red = colonyOf(
      0,
      [
        [5, 5],
        [4, 5],
        [4, 4],
        [4, 6],
      ],
      1
    );
    const blue = colonyOf(1, [[6, 5]], 1);

    fight([red, blue]);

    // 1 + 0.35 - 3 * 0.55 < 0: no pressure, so it stays at full energy.
    expect(red.cells.energy[0]).toBe(1);
  });

  it('hands a bacterium run dry to the strongest enemy around it', () => {
    const red = colonyOf(0, [[5, 5]], 0.01);
    const blue = colonyOf(1, [[6, 5]], 1);
    const green = colonyOf(2, [[4, 5]], 0.5);

    const { captures, deaths } = fight([red, blue, green]);

    expect(captures).toEqual([
      { x: 5, y: 5, victim: 0, victimIndex: 0, winner: 1 },
    ]);
    expect(deaths).toEqual([]);
    expect(red.lost).toBe(1);
  });

  it('keeps a bacterium alive on fumes when no enemy around could take it', () => {
    // Frozen, it does not regenerate: at no energy and with nobody to
    // take it over, it lives on.
    const red = colonyOf(0, [[5, 5]], 0);
    const cryo = hitsOf('cryo-pulse', [red, colonyOf(1, [])]);

    const { captures, deaths } = fight([red], [1], undefined, cryo);

    expect([captures, deaths]).toEqual([[], []]);
    expect(red.cells.energy[0]).toBeCloseTo(balance.energyRegenPerSec * DT);
    expect(red.lost).toBe(0);
  });

  it('lets a stronger attack press harder', () => {
    const red = colonyOf(0, [[5, 5]], 1);
    const blue = colonyOf(1, [[6, 5]], 1);

    fight([red, blue], [1, 2]);

    const pressure = 2 + balance.frontlinePressure;
    expect(red.cells.energy[0]).toBeCloseTo(
      1 - pressure * balance.combatDrainPerSec * DT
    );
  });

  it('adds the food and the pellet bonus on its cell before it regenerates', () => {
    const red = colonyOf(0, [[5, 5]], 0.2);

    fight([red], [1], (grid) => {
      grid.feed[5 * SIZE + 5] = 0.1;
      grid.nutrientBonus[5 * SIZE + 5] = 0.05;
    });

    expect(red.cells.energy[0]).toBeCloseTo(
      0.2 + 0.1 + 0.05 + balance.energyRegenPerSec * DT
    );
  });

  it('hands a tie to the enemy colony that comes first', () => {
    const red = colonyOf(0, [[5, 5]], 0.01);
    const blue = colonyOf(1, [[6, 5]], 1);
    const green = colonyOf(2, [[4, 5]], 1);

    const { captures } = fight([red, blue, green]);

    expect(captures.map(({ winner }) => winner)).toEqual([1]);
  });

  it('lets a toxin cloud kill a bacterium, captured by nobody', () => {
    const red = colonyOf(0, [[5, 5]], 0.01);

    const { captures, deaths } = fight(
      [red],
      [1],
      undefined,
      hitsOf('toxin-bomb', [red, colonyOf(1, [])])
    );

    expect(captures).toEqual([]);
    expect(deaths).toEqual([{ x: 5, y: 5, victim: 0, victimIndex: 0 }]);
    expect(red.lost).toBe(1);
  });

  it('lets antibiotic ground kill a bacterium, captured by nobody', () => {
    const red = colonyOf(0, [[5, 5]], 0.01);

    const { captures, deaths } = fight([red], [1], (grid) => {
      grid.hasZones = true;
      grid.zone[5 * SIZE + 5] = ZONE_CODE.antibiotic;
    });

    expect(captures).toEqual([]);
    expect(deaths).toEqual([{ x: 5, y: 5, victim: 0, victimIndex: 0 }]);
    expect(red.lost).toBe(1);
  });
});

describe('applyCaptures', () => {
  function capture(random: () => number) {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);
    const red = colonyOf(0, [[5, 5]], 0);
    const blue = colonyOf(1, [[6, 5]], 1);
    const colonies = [red, blue];
    buildGrid(grid, colonies);
    const fixtures = new ArenaFixtures(balance, () => 0.5);
    const captures: Capture[] = [
      { x: 5, y: 5, victim: 0, victimIndex: 0, winner: 1 },
    ];
    applyCaptures(grid, colonies, captures, fixtures, balance, random);
    return { grid, blue, fixtures };
  }

  it('converts the bacterium to its killer when it is not digested', () => {
    const { grid, blue, fixtures } = capture(() => 0.99);

    expect(blue.cells.toBacteria()).toContainEqual({
      x: 5,
      y: 5,
      energy: balance.captureEnergy,
    });
    expect(grid.owner[5 * SIZE + 5]).toBe(1);
    expect([blue.captured, fixtures.events.captures]).toEqual([1, 1]);
    expect(grid.feed[5 * SIZE + 5]).toBeCloseTo(balance.feedEnergyPerCapture);
  });

  it('digests it, freeing the cell, when the draw says so', () => {
    const { grid, blue } = capture(() => 0);

    expect(blue.cells.length).toBe(1);
    expect(grid.owner[5 * SIZE + 5]).toBe(EMPTY_CELL);
    expect(blue.captured).toBe(1);
  });

  it('clears the last frame’s food first, even without a capture', () => {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);
    grid.feed[7] = 3;
    grid.fedCells.push(7);
    const fixtures = new ArenaFixtures(balance, () => 0.5);

    applyCaptures(grid, [], [], fixtures, balance, () => 0.5);

    expect(grid.feed[7]).toBe(0);
    expect(grid.fedCells).toEqual([]);
  });
});

describe('clearDeaths', () => {
  it('frees the cells of the dead', () => {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);
    grid.owner[3 * SIZE + 2] = 0;

    clearDeaths(grid, [{ x: 2, y: 3, victim: 0, victimIndex: 0 }]);

    expect(grid.owner[3 * SIZE + 2]).toBe(EMPTY_CELL);
  });
});

describe('the order of the random draws', () => {
  it('draws once per capture, then once per covered bacterium of a strike', () => {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);
    const red = colonyOf(0, [[1, 1]], 1);
    const blue = colonyOf(
      1,
      [
        [5, 5],
        [6, 5],
        [10, 10],
      ],
      1
    );
    const colonies = [red, blue];
    buildGrid(grid, colonies);
    const fixtures = new ArenaFixtures(balance, () => 0.5);
    const hits = weaponHits(
      colonies,
      [
        {
          weapon: 'phage-strike',
          owner: 0,
          x: 5,
          y: 5,
          radius: 2,
          remainingSec: 1,
          durationSec: 1,
        },
      ],
      []
    );
    // Captures digest below consumeChance; phages turn below the share.
    const { random, used } = drawsOf([0.99, 0, 0.99, 0]);
    const captures: Capture[] = [
      { x: 10, y: 10, victim: 1, victimIndex: 2, winner: 0 },
      { x: 1, y: 1, victim: 0, victimIndex: 0, winner: 1 },
    ];

    applyCaptures(grid, colonies, captures, fixtures, balance, random);
    expect(used()).toBe(2);
    // As the step does: the captured leave their colonies before the strike.
    compact(colonies, captures);
    strikePhages(grid, colonies, hits, fixtures, random, 0.25);
    expect(used()).toBe(4);

    // Draw 0.99: red keeps (10, 10); draw 0: blue's capture of (1, 1) is
    // digested; draw 0.99 spares (5, 5); draw 0 turns (6, 5).
    expect(placesOf(red)).toEqual([
      [10, 10],
      [6, 5],
    ]);
    expect(placesOf(blue)).toEqual([[5, 5]]);
    expect(grid.owner[1 * SIZE + 1]).toBe(EMPTY_CELL);
  });
});
