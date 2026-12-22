import { CpuGrid, EMPTY_CELL, WALL_CELL } from './cpu-grid';
import { freeNeighbour, hasFreeNeighbour } from './free-cells';

const SIZE = 6;

/** A grid packed with colony 0, but for these cells. */
function packed(...free: [number, number][]): CpuGrid {
  const grid = new CpuGrid();
  grid.resize(SIZE, SIZE, 3);
  grid.owner.fill(0);
  for (const [x, y] of free) {
    grid.owner[y * SIZE + x] = EMPTY_CELL;
  }
  return grid;
}

describe('freeNeighbour', () => {
  it('finds the first free cell from the given neighbour on', () => {
    // (3, 2) is neighbour 1 of (3, 3), (4, 3) neighbour 4.
    const grid = packed([3, 2], [4, 3]);

    expect(freeNeighbour(grid, 3, 3, 0)).toBe(2 * SIZE + 3);
    expect(freeNeighbour(grid, 3, 3, 2)).toBe(3 * SIZE + 4);
    // From neighbour 5 on it wraps round to neighbour 1.
    expect(freeNeighbour(grid, 3, 3, 5)).toBe(2 * SIZE + 3);
  });

  it('answers -1 when bacteria and walls fill all eight', () => {
    const grid = packed();
    grid.owner[2 * SIZE + 2] = WALL_CELL;

    expect(freeNeighbour(grid, 3, 3, 0)).toBe(-1);
  });

  it('never looks beyond the arena or wraps round a row', () => {
    // (5, 0) would be (-1, 1)'s cell if the row wrapped.
    const grid = packed([5, 0]);

    expect(freeNeighbour(grid, 0, 1, 0)).toBe(-1);
    expect(hasFreeNeighbour(grid, 0, 1)).toBe(false);
  });
});

describe('hasFreeNeighbour', () => {
  it('tells room from none, inside and at the edge', () => {
    expect(hasFreeNeighbour(packed([4, 4]), 3, 3)).toBe(true);
    expect(hasFreeNeighbour(packed([4, 4]), 1, 1)).toBe(false);
    expect(hasFreeNeighbour(packed([1, 0]), 0, 0)).toBe(true);
    expect(hasFreeNeighbour(packed(), 0, 0)).toBe(false);
  });
});
