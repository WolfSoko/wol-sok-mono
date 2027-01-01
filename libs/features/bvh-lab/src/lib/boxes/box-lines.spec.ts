import { DepthAt, piecesOf } from './box-lines';

/** at the origin, looking along -z, in a square picture */
const camera = new Float32Array([0, 0, 0, 0, 0, -1, 1, 0, 0, 0, 1, 0, 0, 1, 0]);
const SIZE = { width: 100, height: 100 };
const pieces = (
  from: [number, number, number],
  to: [number, number, number],
  depthAt: DepthAt | null
) => piecesOf(camera, from, to, SIZE, 1, depthAt);

describe('the lines of a box', () => {
  it('are one piece where nothing is before them', () => {
    const [piece, ...more] = pieces([-2, 0, -4], [2, 0, -4], () => Infinity);
    expect(more).toEqual([]);
    expect(piece.hidden).toBe(false);
    expect(piece.from.x).toBeCloseTo(0.25);
    expect(piece.to.x).toBeCloseTo(0.75);
  });

  it('are hidden where the scene is nearer', () => {
    const wall: DepthAt = (x) => (x > 0.5 ? 2 : Infinity);
    const found = pieces([-2, 0, -4], [2, 0, -4], wall);
    expect(found.map(({ hidden }) => hidden)).toEqual([false, true]);
    expect(found[0].to.x).toBeCloseTo(0.5, 1);
    expect(found[1].from).toEqual(found[0].to);
  });

  it('dive behind a wall at the right depth', () => {
    // from 2 to 10 away, a little to the right; the wall stands at 5
    const wall: DepthAt = (x, y) => 5 * Math.hypot(1, 2 * x - 1, 1 - 2 * y);
    const found = pieces([1, 0, -2], [1, 0, -10], wall);
    expect(found.map(({ hidden }) => hidden)).toEqual([false, true]);
    // what is 5 away and 1 to the right appears at 0.6
    expect(found[0].to.x).toBeCloseTo(0.6, 1);
  });

  it('do not sink into the surface they lie on', () => {
    const wall: DepthAt = (x, y) => 4 * Math.hypot(1, 2 * x - 1, 1 - 2 * y);
    const found = pieces([-3, 1, -4], [3, 1, -4], wall);
    expect(found.map(({ hidden }) => hidden)).toEqual([false]);
  });

  it('end at the edge of the picture and at the camera', () => {
    const [across] = pieces([-40, 0, -4], [40, 0, -4], () => Infinity);
    expect([across.from.x, across.to.x]).toEqual([
      expect.closeTo(0),
      expect.closeTo(1),
    ]);
    const [through] = pieces([0.1, 0, -4], [0.1, 0, 4], null);
    expect(through.to.x).toBeCloseTo(1);
    expect(pieces([0, 0, 1], [0, 0, 4], null)).toEqual([]);
    expect(pieces([9, 0, -4], [9, 2, -4], null)).toEqual([]);
  });
});
