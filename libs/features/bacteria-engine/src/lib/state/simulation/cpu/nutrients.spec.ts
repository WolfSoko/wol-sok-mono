import { colonyOf } from '../../../../testing/cpu-colonies';
import { ArenaFixtures } from '../arena-fixtures';
import { GameBalance, gameBalance } from '../game-balance';
import { CpuGrid } from './cpu-grid';
import {
  clearFeed,
  clearNutrientBonus,
  leaveFood,
  updateNutrients,
} from './nutrients';
import { buildGrid } from './occupancy';

const SIZE = 12;
const balance: GameBalance = { ...gameBalance, nutrientRadius: 1 };

function arena() {
  const grid = new CpuGrid();
  grid.resize(SIZE, SIZE, 4);
  const fixtures = new ArenaFixtures(balance, () => 0.5);
  fixtures.pellets.nutrients = [{ x: 5, y: 5, amount: 1000 }];
  return { grid, fixtures };
}

describe('updateNutrients', () => {
  it('hands the bonus to the bacteria inside the pellet box only', () => {
    const { grid, fixtures } = arena();
    const red = colonyOf(0, [
      [5, 5],
      [8, 8],
    ]);
    const blue = colonyOf(1, [[6, 4]]);
    buildGrid(grid, [red, blue]);

    updateNutrients(grid, [red, blue], fixtures, balance, 0.5);

    const gain = balance.nutrientDrainPerSec * 0.5;
    expect(grid.nutrientBonus[5 * SIZE + 5]).toBeCloseTo(gain);
    expect(grid.nutrientBonus[4 * SIZE + 6]).toBeCloseTo(gain);
    expect(grid.nutrientBonus[8 * SIZE + 8]).toBe(0);
    expect(fixtures.pellets.nutrients[0].amount).toBeCloseTo(1000 - 2 * gain);
  });

  it('takes the bonus back in the next step', () => {
    const { grid, fixtures } = arena();
    const red = colonyOf(0, [[5, 5]]);
    buildGrid(grid, [red]);
    updateNutrients(grid, [red], fixtures, balance, 0.5);

    red.cells.x[0] = 9;
    buildGrid(grid, [red]);
    updateNutrients(grid, [red], fixtures, balance, 0.5);

    expect([...grid.nutrientBonus].every((bonus) => bonus === 0)).toBe(true);
  });

  it('credits a pellet eaten up to the colony that ate the most of it', () => {
    const { grid, fixtures } = arena();
    fixtures.pellets.nutrients[0].amount = 1;
    const red = colonyOf(0, [
      [5, 5],
      [4, 5],
    ]);
    const blue = colonyOf(1, [[6, 6]]);
    buildGrid(grid, [red, blue]);

    updateNutrients(grid, [red, blue], fixtures, balance, 0.5);

    expect(red.pellets).toBe(1);
    expect(blue.pellets).toBe(0);
    expect(fixtures.events.pelletsEaten).toBe(1);
  });
});

describe('several pellets', () => {
  it('counts the eaters of each pellet on its own', () => {
    const { grid, fixtures } = arena();
    fixtures.pellets.nutrients = [
      { x: 2, y: 2, amount: 1000 },
      { x: 9, y: 9, amount: 1 },
    ];
    const red = colonyOf(0, [[2, 2]]);
    const blue = colonyOf(1, [[9, 9]]);
    buildGrid(grid, [red, blue]);

    updateNutrients(grid, [red, blue], fixtures, balance, 0.5);

    // Red's bite of the first pellet does not count at the second.
    expect(blue.pellets).toBe(1);
    expect(red.pellets).toBe(0);
  });

  it('hands out nothing at an empty pellet, and keeps no box for it', () => {
    const { grid, fixtures } = arena();
    fixtures.pellets.nutrients = [{ x: 5, y: 5, amount: 0 }];
    const red = colonyOf(0, [[5, 5]]);
    buildGrid(grid, [red]);

    updateNutrients(grid, [red], fixtures, balance, 0.5);

    expect(grid.nutrientBonus[5 * SIZE + 5]).toBe(0);
    expect(grid.bonusBoxCount).toBe(0);
  });
});

describe('clearNutrientBonus', () => {
  it('grows the boxes to hold one per pellet', () => {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);

    clearNutrientBonus(grid, 3);

    expect(grid.bonusBoxes).toHaveLength(12);
    expect(grid.bonusBoxCount).toBe(0);
  });
});

describe('the food of a kill', () => {
  it('feeds its cell and the winner bacteria around it, nobody else', () => {
    const { grid } = arena();
    const red = colonyOf(0, [
      [4, 4],
      [6, 6],
    ]);
    const blue = colonyOf(1, [[5, 4]]);
    buildGrid(grid, [red, blue]);

    leaveFood(grid, 5, 5, 0, 7);

    expect(grid.feed[5 * SIZE + 5]).toBe(7);
    expect(grid.feed[4 * SIZE + 4]).toBe(7);
    expect(grid.feed[6 * SIZE + 6]).toBe(7);
    expect(grid.feed[4 * SIZE + 5]).toBe(0);
    expect(grid.fedCells).toHaveLength(3);
  });

  it('adds up where two kills feed a cell, and is gone once cleared', () => {
    const { grid } = arena();
    const red = colonyOf(0, [[4, 4]]);
    buildGrid(grid, [red]);
    leaveFood(grid, 5, 5, 0, 7);
    leaveFood(grid, 3, 3, 0, 7);

    expect(grid.feed[4 * SIZE + 4]).toBe(14);

    clearFeed(grid);
    expect([...grid.feed].every((food) => food === 0)).toBe(true);
    expect(grid.fedCells).toHaveLength(0);
  });

  it('keeps off the cells beyond the arena', () => {
    const { grid } = arena();
    buildGrid(grid, [colonyOf(0, [[0, 1]])]);

    leaveFood(grid, 0, 0, 0, 7);

    expect(grid.fedCells).toEqual([0, 1 * SIZE]);
  });
});
