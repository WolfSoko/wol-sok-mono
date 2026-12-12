import { canvasPixelSize, gridSize, sameSize } from './grid';

describe('grid sizes', () => {
  it('keeps the short side at the resolution', () => {
    expect(gridSize(128, 1920, 1080)).toEqual({ width: 228, height: 128 });
    expect(gridSize(128, 1080, 1920)).toEqual({ width: 128, height: 228 });
    expect(gridSize(64, 500, 500)).toEqual({ width: 64, height: 64 });
  });

  it('is square for an empty canvas', () => {
    expect(gridSize(128, 0, 300)).toEqual({ width: 128, height: 128 });
  });

  it('caps the pixel ratio and keeps at least a pixel', () => {
    expect(canvasPixelSize(400, 300, 3, 1.5)).toEqual({
      width: 600,
      height: 450,
    });
    expect(canvasPixelSize(400, 300, 1, 2)).toEqual({
      width: 400,
      height: 300,
    });
    expect(canvasPixelSize(0, 0, 2, 2)).toEqual({ width: 1, height: 1 });
  });

  it('compares sizes', () => {
    expect(sameSize({ width: 1, height: 2 }, { width: 1, height: 2 })).toBe(
      true
    );
    expect(sameSize({ width: 1, height: 2 }, { width: 2, height: 1 })).toBe(
      false
    );
  });
});
