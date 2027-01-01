import { fitSize, nextTile, PartSize, Tile } from './renderer';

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

describe('nextTile', () => {
  const frame = { width: 50, height: 20 };
  const tilesOf = (pixels: number): Tile[] => {
    const tiles: Tile[] = [];
    for (
      let tile = nextTile(frame, null, pixels, 8);
      tile;
      tile = nextTile(frame, tile, pixels, 8)
    ) {
      tiles.push(tile);
    }
    return tiles;
  };

  it.each([1, 64, 200, 400, 900, 5000])(
    'covers every pixel once with parts of %i',
    (pixels) => {
      const seen = new Array<number>(frame.width * frame.height).fill(0);
      for (const { x, y, width, height } of tilesOf(pixels)) {
        for (let row = y; row < y + height; row++) {
          for (let column = x; column < x + width; column++) {
            seen[row * frame.width + column]++;
          }
        }
      }
      expect(seen.every((count) => count === 1)).toBe(true);
    }
  );

  it('is never larger than asked for, down to one square', () => {
    for (const pixels of [1, 64, 200, 400, 900]) {
      const largest = Math.max(
        ...tilesOf(pixels).map(({ width, height }) => width * height)
      );
      expect(largest).toBeLessThanOrEqual(Math.max(64, pixels));
    }
  });
});
