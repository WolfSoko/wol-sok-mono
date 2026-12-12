import { AmbientSplats, randomSplat } from './ambient-splats';

/** a fixed sequence of "random" numbers, repeating */
function sequence(...values: number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length];
}

describe('ambient splats', () => {
  it('drops none at rate 0', () => {
    const ambient = new AmbientSplats(sequence(0.5));
    expect(ambient.tick(10, 0)).toEqual([]);
  });

  it('drops splats at the rate, carrying fractions over', () => {
    const ambient = new AmbientSplats(sequence(0.5));
    const counts = Array.from(
      { length: 60 },
      () => ambient.tick(1 / 60, 2).length
    );
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(2);
  });

  it('places random splats away from the edges', () => {
    for (const value of [0, 0.999]) {
      const splat = randomSplat(sequence(value));
      expect(splat.x).toBeGreaterThanOrEqual(0.1);
      expect(splat.x).toBeLessThanOrEqual(0.9);
      expect(splat.y).toBeGreaterThanOrEqual(0.1);
      expect(splat.y).toBeLessThanOrEqual(0.9);
      expect(Math.hypot(splat.dx, splat.dy)).toBeGreaterThan(0);
    }
  });
});
