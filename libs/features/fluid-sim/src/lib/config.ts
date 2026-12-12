import { isHexColor } from './color';

/** Where new dye takes its colour from. */
export type FluidColorMode = 'palette' | 'rainbow' | 'single';

export const FLUID_COLOR_MODES: readonly FluidColorMode[] = [
  'palette',
  'rainbow',
  'single',
];

/** Short side of the velocity grid, in cells. */
export const SIM_RESOLUTIONS = [32, 64, 128, 256] as const;
export type FluidSimResolution = (typeof SIM_RESOLUTIONS)[number];

/** Short side of the dye grid, in cells. */
export const DYE_RESOLUTIONS = [128, 256, 512, 1024, 2048] as const;
export type FluidDyeResolution = (typeof DYE_RESOLUTIONS)[number];

/** Every setting of a running simulation; all of them change live. */
export interface FluidConfig {
  /** Where new dye takes its colour from. */
  readonly colorMode: FluidColorMode;
  /** Hex colours new dye walks through; `single` takes the first. */
  readonly palette: readonly string[];
  /** How fast new dye walks through the palette or the hue circle. */
  readonly colorCycleSpeed: number;
  /** Multiplies the dye's colour when it is drawn. */
  readonly brightness: number;
  /** Hex colour behind the dye. */
  readonly background: string;
  /** Lights the dye from its gradient, so it looks like raised ink. */
  readonly shading: boolean;
  /** Strength of the vorticity confinement: curls and swirls. */
  readonly vorticity: number;
  /** How thick the fluid is: 0 is water, 1 honey. */
  readonly viscosity: number;
  /** How fast motion fades, per second. */
  readonly velocityDissipation: number;
  /** How fast dye fades, per second. */
  readonly dyeDissipation: number;
  /** Share of last frame's pressure kept as the solver's first guess. */
  readonly pressure: number;
  /** Jacobi iterations of the pressure solve: more is more incompressible. */
  readonly pressureIterations: number;
  /** Size of a splat. */
  readonly splatRadius: number;
  /** How hard a pointer's movement pushes the fluid. */
  readonly splatForce: number;
  /** Random splats per second, for a fluid that moves by itself. */
  readonly ambientSplatRate: number;
  readonly simResolution: FluidSimResolution;
  readonly dyeResolution: FluidDyeResolution;
  /** Caps the device pixel ratio of the canvas. */
  readonly maxPixelRatio: number;
}

/** The settings of how it looks and moves, which presets set. */
export type FluidLook = Omit<FluidConfig, keyof FluidQuality>;

/** The settings of how much work a frame is, which depend on the device. */
export type FluidQuality = Pick<
  FluidConfig,
  'simResolution' | 'dyeResolution' | 'maxPixelRatio'
>;

export interface NumberRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export type FluidNumberKey = {
  [K in keyof FluidConfig]: FluidConfig[K] extends number
    ? FluidConfig[K] extends FluidSimResolution | FluidDyeResolution
      ? never
      : K
    : never;
}[keyof FluidConfig];

/** The range of every free number setting. */
export const FLUID_RANGES: Readonly<Record<FluidNumberKey, NumberRange>> = {
  colorCycleSpeed: { min: 0, max: 2, step: 0.05 },
  brightness: { min: 0.1, max: 2, step: 0.05 },
  vorticity: { min: 0, max: 60, step: 1 },
  viscosity: { min: 0, max: 1, step: 0.01 },
  velocityDissipation: { min: 0, max: 4, step: 0.05 },
  dyeDissipation: { min: 0, max: 4, step: 0.05 },
  pressure: { min: 0, max: 1, step: 0.01 },
  pressureIterations: { min: 4, max: 60, step: 1 },
  splatRadius: { min: 0.01, max: 1, step: 0.01 },
  splatForce: { min: 500, max: 20000, step: 100 },
  ambientSplatRate: { min: 0, max: 5, step: 0.1 },
  maxPixelRatio: { min: 0.5, max: 3, step: 0.25 },
};

export const MAX_PALETTE_COLORS = 8;

/** The look the simulation starts with: the Ink preset. */
export const DEFAULT_FLUID_LOOK: FluidLook = {
  colorMode: 'palette',
  palette: ['#ff2d95', '#7b2dff', '#00d4ff', '#00ffa3'],
  colorCycleSpeed: 0.5,
  brightness: 1,
  background: '#05010d',
  shading: true,
  vorticity: 30,
  viscosity: 0,
  velocityDissipation: 0.2,
  dyeDissipation: 0.7,
  pressure: 0.8,
  pressureIterations: 20,
  splatRadius: 0.25,
  splatForce: 6000,
  ambientSplatRate: 0.6,
};

/** What the defaults need to know about the device. */
export interface FluidDevice {
  /** A finger rather than a mouse is the main pointer. */
  readonly coarsePointer: boolean;
  /** The screen's short side, in CSS pixels. */
  readonly screenShortSide: number;
}

/** A screen narrower than this counts as a phone's. */
const SMALL_SCREEN_SHORT_SIDE = 768;

/** Whether the device is likely a phone or tablet, where work is dear. */
export function isLowPowerDevice(device: FluidDevice): boolean {
  return (
    device.coarsePointer || device.screenShortSide < SMALL_SCREEN_SHORT_SIDE
  );
}

/** The quality settings a device starts with. */
export function qualityDefaults(device: FluidDevice): FluidQuality {
  return isLowPowerDevice(device)
    ? { simResolution: 128, dyeResolution: 512, maxPixelRatio: 1.5 }
    : { simResolution: 128, dyeResolution: 1024, maxPixelRatio: 2 };
}

/** The device the browser runs on; a desktop where there is no window (null). */
export function detectFluidDevice(
  win: Pick<Window, 'matchMedia' | 'screen'> | null = globalThis.window ?? null
): FluidDevice {
  if (!win) {
    return { coarsePointer: false, screenShortSide: Infinity };
  }
  return {
    coarsePointer: win.matchMedia?.('(pointer: coarse)').matches ?? false,
    screenShortSide: Math.min(win.screen.width, win.screen.height),
  };
}

/** The settings a device starts with: the Ink look at its quality. */
export function defaultFluidConfig(device: FluidDevice): FluidConfig {
  return { ...DEFAULT_FLUID_LOOK, ...qualityDefaults(device) };
}

/** The defaults of a desktop, where nothing better is known. */
export const DEFAULT_FLUID_CONFIG: FluidConfig = defaultFluidConfig({
  coarsePointer: false,
  screenShortSide: Infinity,
});

/**
 * A valid configuration from anything: a partial object, a stored value of
 * an older version or garbage. Known settings are checked and clamped,
 * unknown ones dropped, and missing or invalid ones come from `fallback`.
 */
export function normalizeFluidConfig(
  value: unknown,
  fallback: FluidConfig = DEFAULT_FLUID_CONFIG
): FluidConfig {
  const input = (
    typeof value === 'object' && value !== null ? value : {}
  ) as Readonly<Record<string, unknown>>;
  const numbers = Object.fromEntries(
    (Object.keys(FLUID_RANGES) as FluidNumberKey[]).map((key) => [
      key,
      clampedNumber(input[key], FLUID_RANGES[key], fallback[key]),
    ])
  ) as Record<FluidNumberKey, number>;
  return {
    ...numbers,
    pressureIterations: Math.round(numbers.pressureIterations),
    colorMode: oneOf(input['colorMode'], FLUID_COLOR_MODES, fallback.colorMode),
    palette: palette(input['palette'], fallback.palette),
    background: isHexColor(input['background'])
      ? input['background']
      : fallback.background,
    shading:
      typeof input['shading'] === 'boolean'
        ? input['shading']
        : fallback.shading,
    simResolution: oneOf(
      input['simResolution'],
      SIM_RESOLUTIONS,
      fallback.simResolution
    ),
    dyeResolution: oneOf(
      input['dyeResolution'],
      DYE_RESOLUTIONS,
      fallback.dyeResolution
    ),
  };
}

function clampedNumber(
  value: unknown,
  range: NumberRange,
  fallback: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(range.max, Math.max(range.min, value));
}

function oneOf<T>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.includes(value as T) ? (value as T) : fallback;
}

function palette(
  value: unknown,
  fallback: readonly string[]
): readonly string[] {
  if (!Array.isArray(value)) {
    return fallback;
  }
  const colors = value.filter(isHexColor).slice(0, MAX_PALETTE_COLORS);
  return colors.length > 0 ? colors : fallback;
}
