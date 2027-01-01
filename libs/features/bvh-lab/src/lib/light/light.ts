import { MATERIAL_LIST, Surface } from '../scene/materials';
import { add, normalize, scale, Vec3 } from '../scene/vec3';

/**
 * What the full light is made of, once for both tracers: `Light`, `Surface`
 * and `Lamp` in native/tinybvh.cpp and in webgpu/light-shader.ts read the
 * numbers in the order packed here.
 */
export interface LightSettings {
  /** how often a path may be mirrored or bent */
  readonly bounces: number;
  readonly sun: boolean;
  /** 0 is evening, 1 is noon */
  readonly sunHeight: number;
  readonly lamps: boolean;
}

/** A glowing ball. */
export interface Lamp {
  readonly center: Vec3;
  readonly radius: number;
  readonly color: Vec3;
}

export const LAMPS: readonly Lamp[] = [
  { center: [-3.1, 2.6, 1.2], radius: 0.16, color: [26, 11, 4] },
  { center: [3.3, 2.1, -6.8], radius: 0.16, color: [4, 10, 26] },
  { center: [0, 5.9, -9.5], radius: 0.2, color: [20, 6, 20] },
];

/** Floats of `Light`: five times a vector and a number. */
export const LIGHT_FLOATS = 20;
/** Where the bounces stand in them. */
export const BOUNCES_FLOAT = 11;
/** Floats per material and per lamp. */
export const SURFACE_FLOATS = 8;
/** What is added up per pixel: red, green, blue, steps, rays and samples. */
export const SUM_FLOATS = 6;

const EVENING = {
  height: 0.5,
  sun: [1.5, 1.05, 0.7],
  zenith: [0.05, 0.09, 0.24],
  horizon: [0.42, 0.34, 0.42],
  below: [0.1, 0.09, 0.1],
} as const;
const NOON = {
  height: 1.15,
  sun: [1.9, 1.75, 1.5],
  zenith: [0.1, 0.26, 0.6],
  horizon: [0.6, 0.72, 0.86],
  below: [0.3, 0.32, 0.32],
} as const;
/** the sun's place around the vertical axis */
const SUN_SIDE = [-0.844, 0.537] as const;

const between = (a: Vec3, b: Vec3, part: number): Vec3 =>
  add(scale(a, 1 - part), scale(b, part));

/** The light of a pass, as both tracers take it. */
export function lightFloats(
  { bounces, sun, sunHeight, lamps }: LightSettings,
  pass: number
): Float32Array<ArrayBuffer> {
  const angle = EVENING.height + (NOON.height - EVENING.height) * sunHeight;
  const direction = normalize([
    SUN_SIDE[0] * Math.cos(angle),
    Math.sin(angle),
    SUN_SIDE[1] * Math.cos(angle),
  ]);
  const color = between(EVENING.sun, NOON.sun, sunHeight);
  return new Float32Array([
    ...direction,
    sun ? 1 : 0,
    ...(sun ? color : scale(color, 0)),
    lamps ? LAMPS.length : 0,
    ...between(EVENING.zenith, NOON.zenith, sunHeight),
    bounces,
    ...between(EVENING.horizon, NOON.horizon, sunHeight),
    pass,
    ...between(EVENING.below, NOON.below, sunHeight),
    0,
  ]);
}

const KINDS: Readonly<Record<Surface['kind'], number>> = {
  matt: 0,
  metal: 1,
  glass: 2,
};

/** All materials, then all lamps, `SURFACE_FLOATS` each. */
export const surfaceFloats = (): Float32Array<ArrayBuffer> =>
  new Float32Array([
    ...MATERIAL_LIST.flatMap(({ surface }) => [
      ...surface.color,
      KINDS[surface.kind],
      surface.rough,
      surface.coat,
      0,
      0,
    ]),
    ...LAMPS.flatMap(({ center, radius, color }) => [
      ...center,
      radius,
      ...color,
      0,
    ]),
  ]);
