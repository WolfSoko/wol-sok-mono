import { fitSize, PartSize } from './renderer';

describe('PartSize', () => {
  it('grows slowly and shrinks at once', () => {
    const part = new PartSize(100);
    part.adjust(100, 0);
    expect(part.amount).toBe(200);
    part.adjust(200, 1600);
    expect(part.amount).toBe(2);
    part.adjust(1, 10_000);
    expect(part.amount).toBe(1);
  });
});

describe('fitSize', () => {
  it('keeps the shape within the budget and never enlarges', () => {
    expect(fitSize({ width: 400, height: 200 }, 20_000)).toEqual({
      width: 200,
      height: 100,
    });
    expect(fitSize({ width: 40, height: 20 }, 20_000)).toEqual({
      width: 40,
      height: 20,
    });
  });
});
