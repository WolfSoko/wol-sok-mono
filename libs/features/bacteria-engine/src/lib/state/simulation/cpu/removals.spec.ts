import { compact } from './removals';
import { colonyOf, placesOf } from '../../../../testing/cpu-colonies';

describe('compact', () => {
  it('removes the listed bacteria of several colonies, keeping the order', () => {
    const red = colonyOf(0, [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]);
    const blue = colonyOf(1, [
      [0, 1],
      [1, 1],
    ]);

    compact(
      [red, blue],
      [{ victim: 0, victimIndex: 1 }],
      [
        { victim: 0, victimIndex: 3 },
        { victim: 1, victimIndex: 0 },
      ]
    );

    expect(placesOf(red)).toEqual([
      [0, 0],
      [2, 0],
    ]);
    expect(placesOf(blue)).toEqual([[1, 1]]);
  });

  it('leaves a colony without removals alone', () => {
    const red = colonyOf(0, [[0, 0]]);
    const blue = colonyOf(1, [[5, 5]]);
    const cells = blue.cells;

    compact([red, blue], [{ victim: 0, victimIndex: 0 }]);

    expect(red.cells.length).toBe(0);
    expect(blue.cells).toBe(cells);
    expect(placesOf(blue)).toEqual([[5, 5]]);
  });
});
