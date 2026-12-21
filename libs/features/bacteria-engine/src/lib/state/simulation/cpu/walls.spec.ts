import { gameBalance } from '../game-balance';
import { ArenaFixtures } from '../arena-fixtures';
import { GameMap, gateState } from '../../levels/maps';
import { CpuGrid, EMPTY_CELL, WALL_CELL } from './cpu-grid';
import {
  advanceDynamicWalls,
  evictFromWalls,
  findEscape,
  stampWalls,
} from './walls';
import { colonyOf, placesOf } from '../../../../testing/cpu-colonies';

const SIZE = 12;

/** A static wall in column 0, and a 2x2 gate at (5, 5) open in the first second. */
const gateMap: GameMap = {
  id: 'gate',
  name: 'Gate',
  description: '',
  createWalls: () => [{ x: 0, y: 0, width: 1, height: SIZE }],
  createDynamicWalls: (_width, _height, timeSec) => [
    {
      x: 5,
      y: 5,
      width: 2,
      height: 2,
      ...gateState({ periodSec: 2, closedSec: 1, warningSec: 0.5 }, timeSec),
    },
  ],
};

function arena(): { grid: CpuGrid; fixtures: ArenaFixtures } {
  const grid = new CpuGrid();
  grid.resize(SIZE, SIZE, 4);
  const fixtures = new ArenaFixtures(gameBalance, () => 0.5);
  fixtures.setMap(gateMap);
  stampWalls(grid, fixtures, 0);
  return { grid, fixtures };
}

describe('stampWalls', () => {
  it('stamps the static walls, leaving an open gate open', () => {
    const { grid } = arena();

    expect(grid.staticOwner[3 * SIZE]).toBe(WALL_CELL);
    expect(grid.baseOwner[3 * SIZE]).toBe(WALL_CELL);
    expect(grid.baseOwner[5 * SIZE + 5]).toBe(EMPTY_CELL);
    expect(grid.hasZones).toBe(false);
  });

  it('stamps a gate that is shut at the match time', () => {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);
    const fixtures = new ArenaFixtures(gameBalance, () => 0.5);
    fixtures.setMap(gateMap);

    stampWalls(grid, fixtures, 1.5);

    expect(grid.baseOwner[5 * SIZE + 5]).toBe(WALL_CELL);
    expect(grid.staticOwner[5 * SIZE + 5]).toBe(EMPTY_CELL);
  });

  it('clears the moving walls while the grid has no size', () => {
    const fixtures = new ArenaFixtures(gameBalance, () => 0.5);
    fixtures.setMap(gateMap);
    fixtures.startWalls(SIZE, SIZE, 0);

    stampWalls(new CpuGrid(), fixtures, 0);

    expect(fixtures.dynamicWalls).toEqual([]);
  });
});

describe('advanceDynamicWalls', () => {
  it('pushes a bacterium out of a gate that closes on it', () => {
    const { grid, fixtures } = arena();
    const red = colonyOf(0, [[5, 5]]);

    advanceDynamicWalls(grid, [red], fixtures, 1.5);

    const [[x, y]] = placesOf(red);
    expect(grid.baseOwner[y * SIZE + x]).toBe(EMPTY_CELL);
    expect(Math.max(Math.abs(x - 5), Math.abs(y - 5))).toBe(1);
    expect(grid.owner[y * SIZE + x]).toBe(0);
    expect(fixtures.events.crushed).toBe(0);
  });

  it('leaves the bacteria alone while no wall moves', () => {
    const { grid, fixtures } = arena();
    const red = colonyOf(0, [[5, 5]]);

    advanceDynamicWalls(grid, [red], fixtures, 0.1);

    expect(placesOf(red)).toEqual([[5, 5]]);
  });
});

describe('evictFromWalls', () => {
  it('crushes a trapped bacterium with no free cell in reach, and counts it', () => {
    const { grid, fixtures } = arena();
    grid.baseOwner.fill(WALL_CELL);
    grid.baseOwner[0] = EMPTY_CELL;
    const red = colonyOf(0, [
      [0, 0],
      [5, 5],
    ]);

    evictFromWalls(grid, [red], fixtures);

    expect(placesOf(red)).toEqual([[0, 0]]);
    expect(red.lost).toBe(1);
    expect(fixtures.events.crushed).toBe(1);
  });

  it('does nothing when no bacterium stands in a wall', () => {
    const { grid, fixtures } = arena();
    grid.owner.fill(7);
    const red = colonyOf(0, [[3, 3]]);

    evictFromWalls(grid, [red], fixtures);

    // The occupancy is only rebuilt once someone is trapped.
    expect(grid.owner[0]).toBe(7);
    expect(placesOf(red)).toEqual([[3, 3]]);
  });
});

describe('findEscape', () => {
  function packed(): CpuGrid {
    const grid = new CpuGrid();
    grid.resize(SIZE, SIZE, 4);
    grid.owner.fill(0);
    return grid;
  }

  it('finds a free cell of the nearest ring first', () => {
    const grid = packed();
    grid.owner[5 * SIZE + 8] = EMPTY_CELL;
    grid.owner[4 * SIZE + 5] = EMPTY_CELL;

    expect(findEscape(grid, 5, 5, 3)).toBe(4 * SIZE + 5);
  });

  it('looks no further than its reach', () => {
    const grid = packed();
    grid.owner[5 * SIZE + 9] = EMPTY_CELL;

    expect(findEscape(grid, 5, 5, 3)).toBe(-1);
    expect(findEscape(grid, 5, 5, 4)).toBe(5 * SIZE + 9);
  });

  it('skips the cells beyond the arena', () => {
    const grid = packed();

    expect(findEscape(grid, 0, 0, 3)).toBe(-1);
  });
});
