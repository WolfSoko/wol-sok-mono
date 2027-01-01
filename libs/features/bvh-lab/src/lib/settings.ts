import {
  BUILDER_IDS,
  LEAF_LIMITS,
  NODE_WIDTHS,
  SIDE_IDS,
  SideId,
  Variant,
} from './builders';
import { LAYER_IDS, LayerId } from './layers';
import { LightSettings } from './light/light';
import { SCENE_SIZES, SceneSize } from './scene/temple-scene';

export const RENDERER_PREFERENCES = ['auto', 'webgpu', 'cpu'] as const;
export type RendererPreference = (typeof RENDERER_PREFERENCES)[number];

/** "auto" is the full light where the GPU is fast enough for it. */
export const LIGHT_PREFERENCES = ['auto', 'simple', 'full'] as const;
export type LightPreference = (typeof LIGHT_PREFERENCES)[number];

/** Everything the visitor can set. */
export interface LabSettings extends LightSettings {
  readonly size: SceneSize;
  readonly harp: boolean;
  /** side A, and side B while comparing */
  readonly variants: Readonly<Record<SideId, Variant>>;
  readonly compare: boolean;
  /** B's left edge, 0–1 across the picture */
  readonly divider: number;
  /** the side the controls change */
  readonly side: SideId;
  readonly renderer: RendererPreference;
  readonly light: LightPreference;
  /** how many samples of the full light each pixel gets */
  readonly passes: number;
  readonly layer: LayerId;
  /** 0 shows the final image, 1 only the layer */
  readonly blend: number;
  /** whether the boxes at `level` are drawn over the picture */
  readonly boxes: boolean;
  /** the tree level of the boxes and the level layer, 0 is the root */
  readonly level: number;
  /** the count the heatmap's brightest colour stands for */
  readonly maxSteps: number;
  readonly maxTests: number;
  readonly maxAllSteps: number;
}

export type LabNumberKey =
  | 'divider'
  | 'blend'
  | 'level'
  | 'maxSteps'
  | 'maxTests'
  | 'maxAllSteps'
  | 'bounces'
  | 'sunHeight'
  | 'passes';

export const LAB_RANGES: Readonly<
  Record<LabNumberKey, { min: number; max: number; step: number }>
> = {
  divider: { min: 0, max: 1, step: 0.01 },
  blend: { min: 0, max: 1, step: 0.05 },
  level: { min: 0, max: 60, step: 1 },
  maxSteps: { min: 20, max: 1000, step: 20 },
  maxTests: { min: 10, max: 1000, step: 10 },
  maxAllSteps: { min: 50, max: 3000, step: 50 },
  bounces: { min: 0, max: 8, step: 1 },
  sunHeight: { min: 0, max: 1, step: 0.05 },
  passes: { min: 8, max: 256, step: 8 },
};

const SMALL_SCREEN = 768;

/** Whether the small scene suits this device better. */
export function isLowPowerDevice(
  view: Window | undefined = globalThis.window
): boolean {
  return (
    (view?.matchMedia?.('(pointer: coarse)').matches ?? false) ||
    Math.min(view?.innerWidth ?? Infinity, view?.innerHeight ?? Infinity) <
      SMALL_SCREEN
  );
}

export function defaultSettings(lowPower = false): LabSettings {
  return {
    size: lowPower ? 'small' : 'medium',
    harp: true,
    variants: {
      a: { builder: 'sbvh', width: 2, leafLimit: 4 },
      b: { builder: 'binned', width: 2, leafLimit: 4 },
    },
    compare: false,
    divider: 0.5,
    side: 'a',
    renderer: 'auto',
    light: 'auto',
    bounces: 4,
    sun: true,
    sunHeight: 0.3,
    lamps: true,
    passes: 64,
    layer: 'final',
    blend: 1,
    boxes: false,
    level: 8,
    maxSteps: 160,
    maxTests: 50,
    maxAllSteps: 400,
  };
}

type Given = Readonly<Record<string, unknown>>;

const asObject = (value: unknown): Given =>
  typeof value === 'object' && value !== null ? (value as Given) : {};

const oneOf = <T>(options: readonly T[], value: unknown, fallback: T): T =>
  (options as readonly unknown[]).includes(value) ? (value as T) : fallback;

function normalizeVariant(value: unknown, fallback: Variant): Variant {
  const given = asObject(value);
  return {
    builder: oneOf(BUILDER_IDS, given['builder'], fallback.builder),
    width: oneOf(NODE_WIDTHS, given['width'], fallback.width),
    leafLimit: oneOf(LEAF_LIMITS, given['leafLimit'], fallback.leafLimit),
  };
}

/** Valid settings out of anything, such as a stored value of an old version. */
export function normalizeSettings(
  value: unknown,
  defaults: LabSettings
): LabSettings {
  const given = asObject(value);
  const number = (key: LabNumberKey): number => {
    const { min, max } = LAB_RANGES[key];
    const candidate = given[key];
    return typeof candidate === 'number' && Number.isFinite(candidate)
      ? Math.min(max, Math.max(min, candidate))
      : defaults[key];
  };
  const variants = asObject(given['variants']);
  const compare = oneOf([true, false], given['compare'], defaults.compare);
  return {
    size: oneOf(SCENE_SIZES, given['size'], defaults.size),
    harp: oneOf([true, false], given['harp'], defaults.harp),
    variants: {
      // the first version kept its one builder at the top
      a: normalizeVariant(variants['a'] ?? given, defaults.variants.a),
      b: normalizeVariant(variants['b'], defaults.variants.b),
    },
    compare,
    divider: number('divider'),
    side: compare ? oneOf(SIDE_IDS, given['side'], defaults.side) : 'a',
    renderer: oneOf(RENDERER_PREFERENCES, given['renderer'], defaults.renderer),
    light: oneOf(LIGHT_PREFERENCES, given['light'], defaults.light),
    bounces: Math.round(number('bounces')),
    sun: oneOf([true, false], given['sun'], defaults.sun),
    sunHeight: number('sunHeight'),
    lamps: oneOf([true, false], given['lamps'], defaults.lamps),
    passes: Math.round(number('passes')),
    layer: oneOf(LAYER_IDS, given['layer'], defaults.layer),
    blend: number('blend'),
    boxes: oneOf([true, false], given['boxes'], defaults.boxes),
    level: Math.round(number('level')),
    maxSteps: number('maxSteps'),
    maxTests: number('maxTests'),
    maxAllSteps: number('maxAllSteps'),
  };
}
