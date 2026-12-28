import { arenaBox, inView, passBox } from './colony-box';

const ARENA = { width: 32, height: 16 };
const WHOLE = { x: 0, y: 0, ...ARENA };
const BOUNDS = { minX: 4, minY: 5, maxX: 9, maxY: 8 };

describe('arenaBox', () => {
  it('ends just past the last cell', () => {
    expect(arenaBox(BOUNDS, 0, ARENA)).toEqual([4, 5, 10, 9]);
  });

  it('grows by the margin and stops at the edges of the arena', () => {
    expect(arenaBox(BOUNDS, 3, ARENA)).toEqual([1, 2, 13, 12]);
    expect(arenaBox(BOUNDS, 40, ARENA)).toEqual([0, 0, 32, 16]);
  });
});

describe('inView', () => {
  const beside = { x: 12, y: 0, width: 8, height: 16 };

  it('counts the margin around the colony', () => {
    expect(inView(BOUNDS, 0, ARENA, WHOLE)).toBe(true);
    expect(inView(BOUNDS, 0, ARENA, beside)).toBe(false);
    expect(inView(BOUNDS, 3, ARENA, beside)).toBe(true);
  });

  it('takes a box that only touches the view as out of it', () => {
    expect(inView(BOUNDS, 2, ARENA, beside)).toBe(false);
  });
});

describe('passBox', () => {
  it('is the box in the arena with all of it in view', () => {
    expect(passBox(BOUNDS, 3, ARENA, WHOLE)).toEqual([1, 2, 13, 12]);
  });

  it('is cut to the view grown by the margin, rounded out to whole cells', () => {
    const view = { x: 6.5, y: 6.5, width: 1.2, height: 1.2 };

    expect(passBox(BOUNDS, 1, ARENA, view)).toEqual([5, 5, 9, 9]);
  });

  it('comes out empty, never negative, for a colony out of view', () => {
    const view = { x: 24, y: 12, width: 8, height: 4 };

    const [x0, y0, x1, y1] = passBox(BOUNDS, 1, ARENA, view);

    expect([x1 - x0, y1 - y0]).toEqual([0, 0]);
  });
});
