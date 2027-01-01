import { BUILDER_IDS, BuilderId, LEAF_LIMITS, LeafLimit } from './builders';
import { LAYER_IDS, LayerId } from './layers';
import { SCENE_SIZES, SceneSize } from './scene/temple-scene';

export const RENDERER_PREFERENCES = ['auto', 'webgpu', 'cpu'] as const;
export type RendererPreference = (typeof RENDERER_PREFERENCES)[number];

/** Everything the visitor can set. */
export interface LabSettings {
  readonly size: SceneSize;
  readonly harp: boolean;
  readonly builder: BuilderId;
  readonly leafLimit: LeafLimit;
  readonly renderer: RendererPreference;
  readonly layer: LayerId;
  /** 0 shows the final image, 1 only the layer */
  readonly blend: number;
  /** the tree level the level layer shows, 0 is the root */
  readonly level: number;
  /** the count the heatmap's brightest colour stands for */
  readonly maxSteps: number;
  readonly maxTests: number;
}

export type LabNumberKey = 'blend' | 'level' | 'maxSteps' | 'maxTests';

export const LAB_RANGES: Readonly<
  Record<LabNumberKey, { min: number; max: number; step: number }>
> = {
  blend: { min: 0, max: 1, step: 0.05 },
  level: { min: 0, max: 30, step: 1 },
  maxSteps: { min: 20, max: 1000, step: 20 },
  maxTests: { min: 10, max: 1000, step: 10 },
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
    builder: 'sbvh',
    leafLimit: 4,
    renderer: 'auto',
    layer: 'final',
    blend: 1,
    level: 8,
    maxSteps: 160,
    maxTests: 50,
  };
}

/** Valid settings out of anything, such as a stored value of an old version. */
export function normalizeSettings(
  value: unknown,
  defaults: LabSettings
): LabSettings {
  const given = (
    typeof value === 'object' && value !== null ? value : {}
  ) as Partial<Record<keyof LabSettings, unknown>>;
  const oneOf = <T>(options: readonly T[], key: keyof LabSettings): T =>
    (options as readonly unknown[]).includes(given[key])
      ? (given[key] as T)
      : (defaults[key] as T);
  const number = (key: LabNumberKey): number => {
    const { min, max } = LAB_RANGES[key];
    const candidate = given[key];
    return typeof candidate === 'number' && Number.isFinite(candidate)
      ? Math.min(max, Math.max(min, candidate))
      : defaults[key];
  };
  return {
    size: oneOf(SCENE_SIZES, 'size'),
    harp: oneOf([true, false], 'harp'),
    builder: oneOf(BUILDER_IDS, 'builder'),
    leafLimit: oneOf(LEAF_LIMITS, 'leafLimit'),
    renderer: oneOf(RENDERER_PREFERENCES, 'renderer'),
    layer: oneOf(LAYER_IDS, 'layer'),
    blend: number('blend'),
    level: Math.round(number('level')),
    maxSteps: number('maxSteps'),
    maxTests: number('maxTests'),
  };
}
