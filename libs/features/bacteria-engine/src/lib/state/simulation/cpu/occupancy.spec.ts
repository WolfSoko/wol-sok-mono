import { colonyOf } from '../../../../testing/cpu-colonies';
import { CpuGrid, EMPTY_CELL, WALL_CELL } from './cpu-grid';
import { buildGrid, crowdedCells } from './occupancy';

const SIZE = 8;
const CELL = 4;

function grid(): CpuGrid {
  const result = new CpuGrid();
  result.resize(SIZE, SIZE, CELL);
  return result;
}

describe('buildGrid', () => {
  it('lays the bacteria and their energy into the walls, clamped into the arena', () => {
    const arena = grid();
    arena.baseOwner[7] = WALL_CELL;
    arena.baseOwner[3] = WALL_CELL;
    const red = colonyOf(0, [[1, 1]], 60);
    const blue = colonyOf(1, [[9, -2]], 40);

    buildGrid(arena, [red, blue]);

    expect(arena.owner[1 * SIZE + 1]).toBe(0);
    expect(arena.energy[1 * SIZE + 1]).toBe(60);
    // (9, -2) is clamped to (7, 0), its own position too.
    expect(arena.owner[7]).toBe(1);
    expect([blue.cells.x[0], blue.cells.y[0]]).toEqual([7, 0]);
    expect(arena.owner[2]).toBe(EMPTY_CELL);
    // A wall no bacterium stands in stays a wall.
    expect(arena.owner[3]).toBe(WALL_CELL);
  });

  it('counts each colony per coarse cell, and all of them together', () => {
    const arena = grid();
    const red = colonyOf(0, [
      [0, 0],
      [1, 1],
      [5, 5],
    ]);
    const blue = colonyOf(1, [[2, 3]]);

    buildGrid(arena, [red, blue]);

    const coarse = arena.influenceWidth * arena.influenceHeight;
    expect([...arena.influence.subarray(0, coarse)]).toEqual([2, 0, 0, 1]);
    expect([...arena.influence.subarray(coarse)]).toEqual([1, 0, 0, 0]);
    expect([...arena.influenceTotal]).toEqual([3, 0, 0, 1]);
  });

  it('reallocates the colony fields when the colony count changes', () => {
    const arena = grid();
    buildGrid(arena, [colonyOf(0, [[0, 0]])]);
    const huntFieldX = arena.huntFieldX;

    buildGrid(arena, [colonyOf(0, [[0, 0]]), colonyOf(1, [[7, 7]])]);

    expect(arena.huntFieldX).not.toBe(huntFieldX);
    expect(arena.influence).toHaveLength(4 * 2);
    expect(arena.enemiesNear).toHaveLength(4 * 2);
  });

  it('clears the last step: a bacterium gone leaves its cell and count', () => {
    const arena = grid();
    const red = colonyOf(0, [[1, 1]]);
    buildGrid(arena, [red]);

    red.cells.keep(Uint8Array.of(1));
    buildGrid(arena, [red]);

    expect(arena.owner[1 * SIZE + 1]).toBe(EMPTY_CELL);
    expect([...arena.influenceTotal]).toEqual([0, 0, 0, 0]);
  });
});

describe('the hunt field', () => {
  /** A 4x1 coarse row: red in coarse cell 0, blue in coarse cell 2. */
  function row() {
    const arena = new CpuGrid();
    arena.resize(16, 4, CELL);
    const red = colonyOf(0, [[1, 1]]);
    const blue = colonyOf(1, [[9, 1]]);
    buildGrid(arena, [red, blue]);
    return arena;
  }

  it('points each colony at the enemies around, where there are any', () => {
    const arena = row();
    const coarse = 4;

    // Red's coarse cell 1 has blue to its right, blue's has red to its left.
    expect(arena.huntFieldX[1]).toBe(1);
    expect(arena.huntFieldX[coarse + 1]).toBe(-1);
    expect(arena.huntFieldY[1]).toBe(0);
  });

  it('marks enemies near only next to a coarse cell with an enemy in it', () => {
    const arena = row();
    const coarse = 4;

    // Red: blue is in cell 2, so cells 1, 2 and 3 have it near.
    expect([...arena.enemiesNear.subarray(0, coarse)]).toEqual([0, 1, 1, 1]);
    // Blue: red is in cell 0, so cells 0 and 1.
    expect([...arena.enemiesNear.subarray(coarse)]).toEqual([1, 1, 0, 0]);
  });
});

describe('the hunt field across rows', () => {
  it('points each colony up or down at the enemies above or below', () => {
    // A 1x4 coarse column: red in coarse row 0, blue in coarse row 2.
    const arena = new CpuGrid();
    arena.resize(4, 16, CELL);
    buildGrid(arena, [colonyOf(0, [[1, 1]]), colonyOf(1, [[1, 9]])]);
    const coarse = 4;

    expect(arena.huntFieldY[1]).toBe(1);
    expect(arena.huntFieldY[coarse + 1]).toBe(-1);
    expect(arena.huntFieldX[1]).toBe(0);
    expect([...arena.enemiesNear.subarray(0, coarse)]).toEqual([0, 1, 1, 1]);
  });
});

describe('crowdedCells', () => {
  it('lists the coarse cells with a bacterium in them or one of the eight around', () => {
    const arena = new CpuGrid();
    arena.resize(20, 20, CELL);
    // One bacterium in coarse cell (0, 0) of the 5x5 coarse grid.
    arena.influenceTotal[0] = 1;

    const crowded = crowdedCells(arena);

    expect([...crowded.subarray(0, arena.crowdedCount)]).toEqual([0, 1, 5, 6]);
  });
});
