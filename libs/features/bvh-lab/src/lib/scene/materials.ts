import { Vec3 } from './vec3';

export interface Material {
  /** linear colour */
  readonly color: Vec3;
  /** 0 is matte, 1 mirrors the sky in its own colour */
  readonly metal: number;
  /** strength of the sun's highlight */
  readonly gloss: number;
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
  jade: 8,
  pearl: 9,
  grass: 10,
} as const;

export const MATERIAL_LIST: readonly Material[] = [
  { color: [0.72, 0.68, 0.6], metal: 0, gloss: 0.15 },
  { color: [0.1, 0.12, 0.16], metal: 0.08, gloss: 0.4 },
  { color: [0.82, 0.77, 0.67], metal: 0, gloss: 0.1 },
  { color: [1, 0.58, 0.12], metal: 0.4, gloss: 1 },
  { color: [0.2, 0.22, 0.27], metal: 0.05, gloss: 0.3 },
  { color: [0.1, 0.45, 0.62], metal: 0, gloss: 0.2 },
  { color: [0.95, 0.36, 0.14], metal: 0, gloss: 0.4 },
  { color: [0.62, 0.04, 0.09], metal: 0.15, gloss: 0.9 },
  { color: [0.05, 0.4, 0.24], metal: 0.15, gloss: 0.9 },
  { color: [0.86, 0.86, 0.9], metal: 0.2, gloss: 0.9 },
  { color: [0.13, 0.36, 0.06], metal: 0, gloss: 0 },
];
