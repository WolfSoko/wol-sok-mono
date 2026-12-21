/** The eight cells around a cell, as offsets, in the order every rule walks them. */
export const NEIGHBOURS: readonly [number, number][] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];
/** {@link NEIGHBOURS} as two arrays, read in the hot loops without destructuring. */
export const NEIGHBOUR_X = Int8Array.from(NEIGHBOURS, ([dx]) => dx);
export const NEIGHBOUR_Y = Int8Array.from(NEIGHBOURS, ([, dy]) => dy);
