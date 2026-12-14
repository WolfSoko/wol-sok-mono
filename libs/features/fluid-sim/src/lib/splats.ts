import { fraction, hueToRgb, parseHexColor, Rgb, samplePalette } from './color';
import { FluidConfig } from './config';

/**
 * A push into the fluid, in screen terms: where (0–1, origin bottom left)
 * and how far the pointer moved since its last splat (screen shares).
 */
export interface SplatRequest {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  /** picks the colour; requests of one pointer share it */
  readonly colorSeed: number;
}

/** A push into the fluid as a backend draws it. */
export interface Splat {
  /** centre, 0–1 of the grid, origin bottom left */
  readonly x: number;
  readonly y: number;
  /** velocity added at the centre, in grid cells per second */
  readonly dx: number;
  readonly dy: number;
  /** dye added at the centre */
  readonly color: Rgb;
  /** the Gaussian's radius term, in squared grid shares */
  readonly radius: number;
}

/** Dye a splat adds: below 1, so a few splats on one spot still blend. */
const SPLAT_DYE = 0.4;

/** Splat radius setting → the Gaussian's term. */
const RADIUS_SCALE = 0.01;

/**
 * The splat of `request` for `config` on a canvas of `aspect` (width /
 * height), at `time` seconds since the start, which walks the colour.
 */
export function toSplat(
  request: SplatRequest,
  config: FluidConfig,
  aspect: number,
  time: number
): Splat {
  return {
    x: request.x,
    y: request.y,
    ...splatForce(request, config.splatForce, aspect),
    color: dyeColor(
      config,
      time * config.colorCycleSpeed * COLOR_CYCLE_RATE + request.colorSeed
    ),
    radius: splatRadius(config.splatRadius, aspect),
  };
}

/** Cycles through the palette or the hue circle at speed 1, per second. */
const COLOR_CYCLE_RATE = 0.2;

/** The dye of new splats at `phase` along the colour mode's loop. */
export function dyeColor(config: FluidConfig, phase: number): Rgb {
  const colors = config.palette
    .map(parseHexColor)
    .filter((color): color is Rgb => color !== null);
  const color =
    config.colorMode === 'rainbow'
      ? hueToRgb(phase)
      : config.colorMode === 'single'
        ? (colors[0] ?? [1, 1, 1])
        : samplePalette(colors, fraction(phase));
  return [color[0] * SPLAT_DYE, color[1] * SPLAT_DYE, color[2] * SPLAT_DYE];
}

/**
 * The Gaussian's radius term for the radius setting: on a wide canvas the
 * splat's x is stretched by the aspect, so the radius grows with it.
 */
export function splatRadius(setting: number, aspect: number): number {
  const radius = setting * RADIUS_SCALE;
  return aspect > 1 ? radius * aspect : radius;
}

/** The velocity a pointer's movement adds, equal in both directions. */
function splatForce(
  request: SplatRequest,
  force: number,
  aspect: number
): Pick<Splat, 'dx' | 'dy'> {
  const dx = aspect < 1 ? request.dx * aspect : request.dx;
  const dy = aspect > 1 ? request.dy / aspect : request.dy;
  return { dx: dx * force, dy: dy * force };
}
