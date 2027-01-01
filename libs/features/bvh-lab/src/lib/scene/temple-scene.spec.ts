import { FLOATS_PER_TRIANGLE } from './mesh-builder';
import { buildTempleScene } from './temple-scene';

describe('buildTempleScene', () => {
  const small = buildTempleScene({ size: 'small', harp: true });

  it('is the same scene every time', () => {
    expect(buildTempleScene({ size: 'small', harp: true }).vertices).toEqual(
      small.vertices
    );
  });

  it('has the sizes the page names', () => {
    expect(small.triangleCount).toBeGreaterThan(90_000);
    expect(small.triangleCount).toBeLessThan(140_000);
    const medium = buildTempleScene({ size: 'medium', harp: true });
    expect(medium.triangleCount).toBeGreaterThan(480_000);
    expect(medium.triangleCount).toBeLessThan(600_000);
    const large = buildTempleScene({ size: 'large', harp: true });
    expect(large.triangleCount).toBeGreaterThan(900_000);
    expect(large.triangleCount).toBeLessThan(1_100_000);
  });

  it('holds only finite coordinates', () => {
    expect(small.vertices.every(Number.isFinite)).toBe(true);
    expect(small.vertices).toHaveLength(
      small.triangleCount * FLOATS_PER_TRIANGLE
    );
  });

  it('leaves out the 72 strings of 8 triangles without the harp, and nothing else', () => {
    const plain = buildTempleScene({ size: 'small', harp: false });
    expect(small.triangleCount - plain.triangleCount).toBe(72 * 8);
    expect(small.vertices.slice(0, plain.vertices.length)).toEqual(
      plain.vertices
    );
  });
});
