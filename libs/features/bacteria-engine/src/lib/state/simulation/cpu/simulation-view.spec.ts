import { ZONE_CODE } from '../../levels/zones';
import { CpuGrid } from './cpu-grid';
import {
  colonyLayers,
  countBlocks,
  nearestEnemy,
  summarize,
} from './simulation-view';
import { colonyOf } from '../../../../testing/cpu-colonies';

function grid(): CpuGrid {
  const result = new CpuGrid();
  result.resize(8, 8, 4);
  return result;
}

describe('summarize', () => {
  it('reports count, centre and scores of each colony', () => {
    const red = colonyOf(0, [
      [1, 1],
      [3, 5],
    ]);
    red.captured = 4;
    red.lost = 2;
    red.pellets = 1;

    const [summary] = summarize(grid(), [red]);

    expect(summary).toEqual({
      playerId: 0,
      color: red.color,
      count: 2,
      captured: 4,
      lost: 2,
      totalEnergy: 200,
      center: { x: 2, y: 3 },
      onHill: 0,
      pellets: 1,
    });
  });

  it('has no centre for a colony that is gone', () => {
    expect(summarize(grid(), [colonyOf(0, [])])[0].center).toBeNull();
  });

  it('counts the bacteria on the hill, only on a map with one', () => {
    const arena = grid();
    arena.zone[1 * 8 + 1] = ZONE_CODE.hill;
    const red = colonyOf(0, [
      [1, 1],
      [2, 2],
    ]);

    expect(summarize(arena, [red])[0].onHill).toBe(0);
    arena.hasHill = true;
    expect(summarize(arena, [red])[0].onHill).toBe(1);
  });
});

describe('countBlocks', () => {
  it('counts each colony into the coarse cells, stamped with the tick', () => {
    const red = colonyOf(0, [
      [0, 0],
      [3, 3],
      [7, 7],
    ]);
    const blue = colonyOf(1, [[4, 0]]);

    const blocks = countBlocks(grid(), [red, blue], 4, 9);

    expect(blocks).toMatchObject({ blocksX: 2, blocksY: 2, cellSize: 4 });
    expect(blocks.tick).toBe(9);
    expect([...blocks.counts[0]]).toEqual([2, 0, 0, 1]);
    expect([...blocks.counts[1]]).toEqual([0, 1, 0, 0]);
  });
});

describe('nearestEnemy', () => {
  const red = colonyOf(0, [[1, 1]]);
  const blue = colonyOf(1, [
    [7, 7],
    [3, 2],
  ]);

  it('finds the closest bacterium of another colony', () => {
    expect(nearestEnemy([red, blue], 0, { x: 0, y: 0 })).toEqual({
      x: 3,
      y: 2,
    });
  });

  it('answers null without an enemy', () => {
    expect(nearestEnemy([red], 0, { x: 0, y: 0 })).toBeNull();
  });
});

describe('colonyLayers', () => {
  it('lays out every colony with its boost target, null without one', () => {
    const red = colonyOf(0, [[1, 1]]);
    const blue = colonyOf(1, [[2, 2]]);
    const target = { x: 5, y: 5 };

    const layers = colonyLayers([red, blue], new Map([[1, target]]));

    expect(layers).toEqual([
      { kind: 'cells', color: red.color, cells: red.cells, boostTarget: null },
      {
        kind: 'cells',
        color: blue.color,
        cells: blue.cells,
        boostTarget: target,
      },
    ]);
  });
});
