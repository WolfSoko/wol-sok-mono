import { colonyOf, placesOf } from '../../../../testing/cpu-colonies';
import { ArenaFixtures } from '../arena-fixtures';
import { ActiveEffect, WEAPON_EFFECTS, WeaponId } from '../evolution';
import { gameBalance } from '../game-balance';
import { CpuGrid } from './cpu-grid';
import { buildGrid } from './occupancy';
import {
  effectDivideFactor,
  strikePhages,
  WeaponHits,
  weaponHits,
} from './weapon-strikes';

const SIZE = 12;

function effect(
  weapon: WeaponId,
  owner: number,
  x = 5,
  y = 5,
  radius = 2
): ActiveEffect {
  return { weapon, owner, x, y, radius, remainingSec: 1, durationSec: 1 };
}

describe('weaponHits', () => {
  const colonies = [colonyOf(0, []), colonyOf(1, [])];

  it('puts a hostile weapon on every colony but its owner', () => {
    const hits = weaponHits(
      colonies,
      [effect('toxin-bomb', 0), effect('cryo-pulse', 1)],
      []
    );

    expect(hits[0].toxins).toEqual([]);
    expect(hits[1].toxins).toHaveLength(1);
    expect(hits[0].cryo).toHaveLength(1);
    expect(hits[1].cryo).toEqual([]);
  });

  it('puts a bloom on its owner only, and a phage strike on the others', () => {
    const hits = weaponHits(
      colonies,
      [effect('agar-bloom', 0), effect('phage-strike', 0)],
      []
    );

    expect(hits[0].blooms).toHaveLength(1);
    expect(hits[1].blooms).toEqual([]);
    expect(hits[1].phages).toHaveLength(1);
    expect(hits[0].phages).toEqual([]);
  });

  it('lets the shield act through the toughness only', () => {
    const hits = weaponHits(colonies, [effect('biofilm-shield', 1)], []);

    expect(hits[0].toughness).toBe(1);
    expect(hits[1].toughness).toBe(WEAPON_EFFECTS.shieldToughnessFactor);
    expect(hits[1].toxins.length + hits[1].cryo.length).toBe(0);
  });

  it('reuses its lists from step to step, emptied', () => {
    const lists: WeaponHits[] = [];
    const first = weaponHits(colonies, [effect('toxin-bomb', 0)], lists);
    const toxins = first[1].toxins;

    const second = weaponHits(colonies, [], lists);

    expect(second).toBe(lists);
    expect(second[1].toxins).toBe(toxins);
    expect(toxins).toEqual([]);
  });
});

describe('strikePhages', () => {
  function strike(draws: number[]) {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);
    const fixtures = new ArenaFixtures(gameBalance, () => 0.5);
    const red = colonyOf(0, [[1, 1]], 1);
    const blue = colonyOf(
      1,
      [
        [5, 5],
        [9, 9],
        [6, 5],
      ],
      0.8
    );
    const colonies = [red, blue];
    buildGrid(grid, colonies);
    const hits = weaponHits(colonies, [effect('phage-strike', 0)], []);
    let next = 0;
    const random = () => {
      if (next >= draws.length) {
        throw new Error(`draw ${next + 1} of ${draws.length}`);
      }
      return draws[next++];
    };
    strikePhages(grid, colonies, hits, fixtures, random, 0.25);
    return { grid, fixtures, red, blue, draws: next };
  }

  it('turns the covered enemies the draw picks, with their energy', () => {
    // Draws for (5, 5) and (6, 5) only: (9, 9) lies outside the circle.
    const { grid, fixtures, red, blue, draws } = strike([0, 0.99]);

    expect(draws).toBe(2);
    expect(red.cells.toBacteria()).toContainEqual({ x: 5, y: 5, energy: 0.8 });
    expect(placesOf(blue)).toEqual([
      [9, 9],
      [6, 5],
    ]);
    expect([red.captured, blue.lost, fixtures.events.captures]).toEqual([
      1, 1, 1,
    ]);
    expect(grid.owner[5 * SIZE + 5]).toBe(0);
    expect(grid.feed[5 * SIZE + 5]).toBe(0.25);
  });

  it('turns nobody when every draw misses', () => {
    const { red, blue } = strike([0.99, 0.99]);

    expect(red.cells.length).toBe(1);
    expect(blue.cells.length).toBe(3);
  });
});

describe('effectDivideFactor', () => {
  it('multiplies the bloom and the freeze where they cover the cell', () => {
    const bloom = [effect('agar-bloom', 0)];
    const cryo = [effect('cryo-pulse', 1)];

    expect(effectDivideFactor(5, 5, bloom, cryo)).toBe(
      WEAPON_EFFECTS.agarBloomDivideFactor * WEAPON_EFFECTS.cryoDivideFactor
    );
    expect(effectDivideFactor(0, 0, bloom, cryo)).toBe(1);
  });
});
