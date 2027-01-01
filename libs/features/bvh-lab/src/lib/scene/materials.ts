import { Vec3 } from './vec3';

export interface Material {
  /** linear colour */
  readonly color: Vec3;
  /** 0 is matte, 1 mirrors the sky in its own colour */
  readonly metal: number;
  /** strength of the sun's highlight */
  readonly gloss: number;
  /** what the full light makes of it */
  readonly surface: Surface;
}

/** How a surface treats the rays of the full light. */
export interface Surface {
  /** linear colour: of matt and metal what is thrown back, of glass what passes */
  readonly color: Vec3;
  /** matt under an optional clear coat, metal or glass */
  readonly kind: 'matt' | 'metal' | 'glass';
  /** how far mirrored rays scatter, 0 is a perfect mirror */
  readonly rough: number;
  /** strength of the clear coat on a matt surface */
  readonly coat: number;
}

/** The index of a material is what a triangle's attributes hold. */
export const MATERIALS = {
  paleTile: 0,
  darkTile: 1,
  marble: 2,
  gold: 3,
  slate: 4,
  sponge: 5,
  string: 6,
  ruby: 7,
  glass: 8,
  mirror: 9,
  grass: 10,
} as const;

const matt = (color: Vec3, coat = 0, rough = 0): Surface => ({
  color,
  kind: 'matt',
  rough,
  coat,
});
const metal = (color: Vec3, rough: number): Surface => ({
  color,
  kind: 'metal',
  rough,
  coat: 0,
});

export const MATERIAL_LIST: readonly Material[] = [
  {
    color: [0.72, 0.68, 0.6],
    metal: 0,
    gloss: 0.15,
    surface: matt([0.72, 0.68, 0.6], 1, 0.05),
  },
  {
    color: [0.1, 0.12, 0.16],
    metal: 0.08,
    gloss: 0.4,
    surface: matt([0.05, 0.06, 0.09], 1, 0.03),
  },
  {
    color: [0.82, 0.77, 0.67],
    metal: 0,
    gloss: 0.1,
    surface: matt([0.8, 0.75, 0.66]),
  },
  {
    color: [1, 0.58, 0.12],
    metal: 0.4,
    gloss: 1,
    surface: metal([1, 0.62, 0.2], 0.16),
  },
  {
    color: [0.2, 0.22, 0.27],
    metal: 0.05,
    gloss: 0.3,
    surface: matt([0.16, 0.17, 0.2], 0.8, 0.1),
  },
  {
    color: [0.1, 0.45, 0.62],
    metal: 0,
    gloss: 0.2,
    surface: matt([0.08, 0.4, 0.58], 0.5, 0.3),
  },
  {
    color: [0.95, 0.36, 0.14],
    metal: 0,
    gloss: 0.4,
    surface: metal([0.95, 0.42, 0.18], 0.35),
  },
  {
    color: [0.62, 0.04, 0.09],
    metal: 0.15,
    gloss: 0.9,
    surface: matt([0.7, 0.03, 0.08], 1, 0.02),
  },
  {
    color: [0.78, 0.9, 0.86],
    metal: 0.35,
    gloss: 1,
    surface: { color: [0.93, 0.98, 0.96], kind: 'glass', rough: 0, coat: 0 },
  },
  {
    color: [0.95, 0.95, 0.97],
    metal: 0.9,
    gloss: 1,
    surface: metal([0.95, 0.95, 0.97], 0.01),
  },
  {
    color: [0.13, 0.36, 0.06],
    metal: 0,
    gloss: 0,
    surface: matt([0.12, 0.33, 0.05]),
  },
];
