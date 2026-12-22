import { CpuGrid, EMPTY_CELL } from './cpu-grid';
import { NEIGHBOURS } from './neighbours';

describe('CpuGrid', () => {
  it('sizes the arena arrays and leaves every cell open', () => {
    const grid = new CpuGrid();

    expect(grid.resize(10, 6, 4)).toBe(true);

    expect(grid.owner).toHaveLength(60);
    expect(grid.feed).toHaveLength(60);
    expect([...grid.baseOwner].every((cell) => cell === EMPTY_CELL)).toBe(true);
    expect(grid.isOpen(9, 5)).toBe(true);
  });

  it('cuts the arena into coarse cells, the last one partial', () => {
    const grid = new CpuGrid();
    grid.resize(10, 6, 4);

    expect([grid.influenceWidth, grid.influenceHeight]).toEqual([3, 2]);
    expect(grid.influenceTotal).toHaveLength(6);
    expect(grid.enemiesAround).toHaveLength(5 * 4);
    // The cell (9, 5) lies in coarse column 2 of coarse row 1.
    expect(grid.coarseRow[5] + grid.coarseColumn[9]).toBe(1 * 3 + 2);
  });

  it('lists the neighbour offsets in the order of the neighbours', () => {
    const grid = new CpuGrid();
    grid.resize(10, 6, 4);

    expect([...grid.neighbourOffsets]).toEqual(
      NEIGHBOURS.map(([dx, dy]) => dy * 10 + dx)
    );
  });

  it('keeps its arrays when the size does not change', () => {
    const grid = new CpuGrid();
    grid.resize(10, 6, 4);
    const owner = grid.owner;

    expect(grid.resize(10, 6, 4)).toBe(false);
    expect(grid.owner).toBe(owner);
  });

  it('tells a wall cell from an open one', () => {
    const grid = new CpuGrid();
    grid.resize(4, 4, 2);
    grid.baseOwner[1 * 4 + 2] = -2;

    expect(grid.isOpen(2, 1)).toBe(false);
    expect(grid.isOpen(1, 2)).toBe(true);
  });

  it('reallocates the colony fields only for another colony count', () => {
    const grid = new CpuGrid();
    grid.resize(8, 8, 4);
    grid.prepareColonyFields(2);
    const huntFieldX = grid.huntFieldX;
    grid.influence[3] = 5;

    grid.prepareColonyFields(2);
    expect(grid.huntFieldX).toBe(huntFieldX);
    expect(grid.influence[3]).toBe(0);

    grid.prepareColonyFields(3);
    expect(grid.huntFieldX).not.toBe(huntFieldX);
    expect(grid.influence).toHaveLength(4 * 3);
    expect(grid.enemiesNear).toHaveLength(4 * 3);
  });
});
