/** A colour as red, green and blue, each 0–1. */
export type Rgb = readonly [number, number, number];

const SHORT_HEX = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const LONG_HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const BYTE = 255;

/** Whether `value` is a CSS hex colour: `#rgb` or `#rrggbb`. */
export function isHexColor(value: unknown): value is string {
  return (
    typeof value === 'string' && (SHORT_HEX.test(value) || LONG_HEX.test(value))
  );
}

/** The colour of a `#rgb` or `#rrggbb` hex string, null for anything else. */
export function parseHexColor(hex: string): Rgb | null {
  const long = LONG_HEX.exec(hex);
  if (long) {
    return [byte(long[1]), byte(long[2]), byte(long[3])];
  }
  const short = SHORT_HEX.exec(hex);
  if (short) {
    return [
      byte(short[1] + short[1]),
      byte(short[2] + short[2]),
      byte(short[3] + short[3]),
    ];
  }
  return null;
}

/** `#rrggbb` of a colour, each channel clamped to 0–1. */
export function toHexColor(color: Rgb): string {
  return `#${color
    .map((channel) =>
      Math.round(clamp01(channel) * BYTE)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/** A fully saturated colour from a hue, 0–1 around the colour wheel. */
export function hueToRgb(hue: number): Rgb {
  const h = fraction(hue) * 6;
  const x = 1 - Math.abs((h % 2) - 1);
  const sector = Math.floor(h);
  const sectors: readonly Rgb[] = [
    [1, x, 0],
    [x, 1, 0],
    [0, 1, x],
    [0, x, 1],
    [x, 0, 1],
    [1, 0, x],
  ];
  return sectors[sector] ?? sectors[0];
}

/**
 * The colour at `phase` along a closed loop through `palette`: 0 is the
 * first colour, each further 1 / length the next one, blended in between,
 * and the last blends back into the first.
 */
export function samplePalette(palette: readonly Rgb[], phase: number): Rgb {
  if (palette.length === 0) {
    return [1, 1, 1];
  }
  const position = fraction(phase) * palette.length;
  const index = Math.floor(position);
  const from = palette[index % palette.length];
  const to = palette[(index + 1) % palette.length];
  return mix(from, to, position - index);
}

/** The colour between `from` (at 0) and `to` (at 1). */
export function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ];
}

/** `value` wrapped into 0 (inclusive) to 1 (exclusive). */
export function fraction(value: number): number {
  return value - Math.floor(value);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function byte(hex: string): number {
  return Number.parseInt(hex, 16) / BYTE;
}
