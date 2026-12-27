import { axisTop, pointAt, usageLines } from './usage-chart-geometry';

describe('axisTop', () => {
  it.each([
    [[], 2],
    [[null, 0], 2],
    [[1, 2], 2],
    [[3], 4],
    [[7, null, 5], 8],
    [[11], 20],
    [[61], 80],
    [[81], 100],
    [[1234], 2000],
  ])('of %j is %i, which has a whole middle', (values, top) => {
    expect(axisTop(values)).toBe(top);
  });
});

describe('usageLines', () => {
  it('draws from the left to the right edge, 0 at the bottom', () => {
    expect(usageLines([0, 1, 2], 2, { openEnd: false })).toEqual({
      line: 'M0 100L50 50L100 0',
      open: '',
      dots: '',
      openDot: '',
    });
  });

  it('breaks at a gap and shows a lone point as a dot', () => {
    expect(usageLines([2, 2, null, 1, null], 2, { openEnd: false })).toEqual({
      line: 'M0 0L25 0',
      open: '',
      dots: 'M75 50h0',
      openDot: '',
    });
  });

  it('draws the way to an unfinished last point on its own', () => {
    expect(usageLines([0, 2, 1], 2, { openEnd: true })).toEqual({
      line: 'M0 100L50 0',
      open: 'M50 0L100 50',
      dots: '',
      openDot: '',
    });
    expect(usageLines([null, 2, 1], 2, { openEnd: true })).toEqual({
      line: '',
      open: 'M50 0L100 50',
      dots: '',
      openDot: '',
    });
    expect(usageLines([2, null, 1], 2, { openEnd: true })).toEqual({
      line: '',
      open: '',
      dots: 'M0 0h0',
      openDot: 'M100 50h0',
    });
    expect(usageLines([2, null], 2, { openEnd: true }).dots).toBe('M0 0h0');
  });
});

describe('pointAt', () => {
  it('takes the nearest point, the outermost beyond the edges', () => {
    expect(pointAt(0.5, 3)).toBe(1);
    expect(pointAt(0.2, 3)).toBe(0);
    expect(pointAt(-1, 3)).toBe(0);
    expect(pointAt(1.2, 3)).toBe(2);
  });
});
