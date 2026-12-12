import {
  hueToRgb,
  isHexColor,
  mix,
  parseHexColor,
  samplePalette,
  toHexColor,
} from './color';

describe('colours', () => {
  it.each([
    ['#ff0000', [1, 0, 0]],
    ['#00FF00', [0, 1, 0]],
    ['#00f', [0, 0, 1]],
  ])('parses %s', (hex, rgb) => {
    expect(parseHexColor(hex)).toEqual(rgb);
  });

  it.each(['red', '#12345', '#gggggg', 'ff0000', ''])(
    'refuses %p as a hex colour',
    (value) => {
      expect(isHexColor(value)).toBe(false);
      expect(parseHexColor(value)).toBeNull();
    }
  );

  it('writes a colour back as #rrggbb, clamped', () => {
    expect(toHexColor([1, 0.5, 2])).toBe('#ff80ff');
    expect(toHexColor([-1, 0, 0])).toBe('#000000');
  });

  it('walks the hue circle', () => {
    expect(hueToRgb(0)).toEqual([1, 0, 0]);
    expect(hueToRgb(1 / 3)).toEqual([0, 1, 0]);
    expect(hueToRgb(2 / 3)).toEqual([0, 0, 1]);
    expect(hueToRgb(1)).toEqual(hueToRgb(0));
  });

  it('blends between palette colours and back into the first', () => {
    const palette = [
      [1, 0, 0],
      [0, 0, 1],
    ] as const;
    expect(samplePalette(palette, 0)).toEqual([1, 0, 0]);
    expect(samplePalette(palette, 0.25)).toEqual([0.5, 0, 0.5]);
    expect(samplePalette(palette, 0.5)).toEqual([0, 0, 1]);
    expect(samplePalette(palette, 0.75)).toEqual([0.5, 0, 0.5]);
    expect(samplePalette(palette, 1.25)).toEqual(samplePalette(palette, 0.25));
  });

  it('takes white for an empty palette', () => {
    expect(samplePalette([], 0.3)).toEqual([1, 1, 1]);
  });

  it('mixes two colours', () => {
    expect(mix([0, 0, 0], [1, 1, 1], 0.25)).toEqual([0.25, 0.25, 0.25]);
  });
});
