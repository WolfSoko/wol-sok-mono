import { heatmapColor } from './heatmap';
import { PixelHit } from './hits';
import { LayerId } from './layers';
import { LightSample } from './light/lit-image';
import { MATERIAL_LIST } from './scene/materials';
import {
  ATTRIBUTES_PER_TRIANGLE,
  FLOATS_PER_TRIANGLE,
  Mesh,
} from './scene/mesh-builder';
import { unpackNormal } from './scene/packed-normal';
import { add, cross, dot, normalize, scale, sub, Vec3 } from './scene/vec3';

/** How the traced image is shown; a change needs no new rays. */
export interface Look {
  readonly layer: LayerId;
  readonly blend: number;
  readonly maxSteps: number;
  readonly maxTests: number;
  readonly maxAllSteps: number;
  /** whether to show the full light, where there is some */
  readonly full: boolean;
}

export interface ShadedScene {
  readonly mesh: Mesh;
  readonly slots: Uint32Array;
  /** the box of each slot at the level shown; empty for other layers */
  readonly labels: Uint32Array;
}

/**
 * The numbers of the light, shared with the shader (webgpu/shaders.ts), which
 * repeats the functions below in WGSL: change both together.
 */
export const LIGHTING = {
  zenith: [0.1, 0.26, 0.6],
  horizon: [0.6, 0.72, 0.86],
  below: [0.3, 0.32, 0.32],
  sun: [1.35, 1.14, 0.86],
  skyLight: [0.34, 0.42, 0.56],
  groundLight: [0.2, 0.17, 0.13],
  glossExponent: 70,
  haze: 0.012,
  depthScale: 14,
  gamma: 2.2,
  exposure: 0.95,
  untraced: [0.03, 0.03, 0.05],
} as const satisfies Record<string, number | Vec3>;

const mix = (a: Vec3, b: Vec3, part: number): Vec3 => [
  a[0] + (b[0] - a[0]) * part,
  a[1] + (b[1] - a[1]) * part,
  a[2] + (b[2] - a[2]) * part,
];
const times = (a: Vec3, b: Vec3): Vec3 => [
  a[0] * b[0],
  a[1] * b[1],
  a[2] * b[2],
];
const gray = (value: number): Vec3 => [value, value, value];

function sky(direction: Vec3, light: Vec3): Vec3 {
  const up = direction[1];
  const base =
    up < 0
      ? mix(LIGHTING.horizon, LIGHTING.below, Math.min(1, -up * 4))
      : mix(LIGHTING.horizon, LIGHTING.zenith, Math.sqrt(up));
  const glow = Math.max(0, dot(direction, light)) ** 400;
  return add(base, scale(LIGHTING.sun, glow));
}

/** A colour of its own for each number. */
export function hashColor(value: number): Vec3 {
  let hash = Math.imul((value + 1) | 0, 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca77);
  hash ^= hash >>> 13;
  const part = (shift: number) => 0.15 + (0.8 * ((hash >>> shift) & 255)) / 255;
  return [part(0), part(8), part(16)];
}

interface Surface {
  readonly normal: Vec3;
  readonly material: number;
}

function surfaceAt(
  mesh: Mesh,
  triangle: number,
  point: Vec3,
  view: Vec3
): Surface {
  const corner = (index: number): Vec3 => {
    const at = triangle * FLOATS_PER_TRIANGLE + index * 4;
    return [mesh.vertices[at], mesh.vertices[at + 1], mesh.vertices[at + 2]];
  };
  const attribute = triangle * ATTRIBUTES_PER_TRIANGLE;
  const a = corner(0);
  const e1 = sub(corner(1), a);
  const e2 = sub(corner(2), a);
  const face = cross(e1, e2);
  const area = dot(face, face);
  const offset = sub(point, a);
  const u = dot(cross(offset, e2), face) / area;
  const v = dot(cross(e1, offset), face) / area;
  const facing = dot(face, view) > 0 ? scale(face, -1) : face;
  const normals = [0, 1, 2].map((index) =>
    towards(unpackNormal(mesh.attributes[attribute + index]), facing)
  );
  return {
    normal: normalize(
      add(
        scale(normals[0], 1 - u - v),
        add(scale(normals[1], u), scale(normals[2], v))
      )
    ),
    material: mesh.attributes[attribute + 3],
  };
}

const towards = (normal: Vec3, side: Vec3): Vec3 =>
  dot(normal, side) < 0 ? scale(normal, -1) : normal;

function sunlit(
  surface: Surface,
  view: Vec3,
  light: Vec3,
  hit: PixelHit
): Vec3 {
  const { color, metal, gloss } = MATERIAL_LIST[surface.material];
  const { normal } = surface;
  const sun = hit.lit ? 1 : 0;
  const diffuse = times(
    color,
    add(
      mix(LIGHTING.groundLight, LIGHTING.skyLight, normal[1] * 0.5 + 0.5),
      scale(LIGHTING.sun, Math.max(0, dot(normal, light)) * sun)
    )
  );
  const mirrored = sub(view, scale(normal, 2 * dot(view, normal)));
  const reflection = times(color, sky(mirrored, light));
  const half = normalize(sub(light, view));
  const highlight =
    gloss * sun * Math.max(0, dot(normal, half)) ** LIGHTING.glossExponent;
  const haze = 1 - Math.exp(-(hit.distance ?? 0) * LIGHTING.haze);
  return mix(
    add(mix(diffuse, reflection, metal), gray(highlight)),
    LIGHTING.horizon,
    haze
  );
}

const toScreen = (color: Vec3): Vec3 =>
  color.map(
    (part) => Math.min(1, Math.max(0, part)) ** (1 / LIGHTING.gamma)
  ) as [number, number, number];

/** Fits the full light to the screen as film would: bright parts fade softly. */
const develop = (color: Vec3): Vec3 =>
  toScreen(
    color.map((part) => {
      const x = part * LIGHTING.exposure;
      return (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    }) as [number, number, number]
  );

/**
 * The colour of a pixel, 0–1 per channel, ready for the screen. With a
 * `sample` of the full light it is the final image instead of the simple one.
 */
export function shadePixel(
  hit: PixelHit,
  camera: Float32Array,
  view: Vec3,
  scene: ShadedScene,
  look: Look,
  sample: LightSample | null = null
): Vec3 {
  const developed = sample && develop(sample.color);
  if (developed && blendOf(look) === 0) {
    return developed;
  }
  if (hit.distance === 0) {
    return developed ?? LIGHTING.untraced;
  }
  const allSteps = sample?.steps ?? hit.steps + hit.shadowSteps;
  const light: Vec3 = [camera[12], camera[13], camera[14]];
  if (hit.distance === null) {
    const background = developed ?? toScreen(sky(view, light));
    const counters = countersOr(hit, allSteps, look, [0, 0, 0]);
    return mix(background, counters, blendOf(look));
  }
  const point = add(
    [camera[0], camera[1], camera[2]],
    scale(view, hit.distance)
  );
  const triangle = scene.slots[hit.slot];
  const surface = surfaceAt(scene.mesh, triangle, point, view);
  const final = developed ?? toScreen(sunlit(surface, view, light, hit));
  const flat = 0.45 + 0.55 * Math.max(0, -dot(surface.normal, view));
  const layer = (): Vec3 => {
    switch (look.layer) {
      case 'level':
        return scale(hashColor(scene.labels[hit.slot] ?? 0), flat);
      case 'depth':
        return gray(Math.exp(-(hit.distance ?? 0) / LIGHTING.depthScale));
      case 'normals':
        return add(scale(surface.normal, 0.5), gray(0.5));
      case 'triangles':
        return scale(hashColor(triangle), flat);
      default:
        return countersOr(hit, allSteps, look, final);
    }
  };
  return mix(final, layer(), blendOf(look));
}

const blendOf = (look: Look): number =>
  look.layer === 'final' ? 0 : look.blend;

/** The heatmaps also cover the sky: a ray that hits nothing walks too. */
function countersOr(
  hit: PixelHit,
  allSteps: number,
  look: Look,
  other: Vec3
): Vec3 {
  switch (look.layer) {
    case 'allSteps':
      return heatmapColor(allSteps / look.maxAllSteps);
    case 'steps':
      return heatmapColor(hit.steps / look.maxSteps);
    case 'tests':
      return heatmapColor(hit.tests / look.maxTests);
    default:
      return other;
  }
}
