import { FluidConfig } from './config';

/**
 * The passes of one simulation step. Both backends implement every one of
 * them, so they offer the same settings.
 */
export type FluidPass =
  /** the velocity field's curl, for the vorticity confinement */
  | 'curl'
  /** pushes the velocity along its curls */
  | 'vorticity'
  /** implicit viscosity: Jacobi iterations of the diffusion */
  | 'diffuse'
  /** the velocity field's divergence */
  | 'divergence'
  /** scales last frame's pressure as the solver's first guess */
  | 'pressure-decay'
  /** Jacobi iterations of the pressure Poisson equation */
  | 'pressure'
  /** subtracts the pressure gradient: the velocity becomes divergence free */
  | 'gradient-subtract'
  /** carries the velocity along itself */
  | 'advect-velocity'
  /** carries the dye along the velocity */
  | 'advect-dye';

export const FLUID_PASSES: readonly FluidPass[] = [
  'curl',
  'vorticity',
  'diffuse',
  'divergence',
  'pressure-decay',
  'pressure',
  'gradient-subtract',
  'advect-velocity',
  'advect-dye',
];

/** A pass of the step and how often it runs in a row. */
export interface PlannedPass {
  readonly pass: FluidPass;
  readonly iterations: number;
}

/** Jacobi iterations of the viscosity's diffusion, where it is on. */
export const VISCOSITY_ITERATIONS = 20;

/**
 * The passes of one step for `config`, in order. Passes a setting turns
 * off (no vorticity, no viscosity) are left out, so they cost nothing.
 */
export function planStep(config: FluidConfig): readonly PlannedPass[] {
  return [
    ...(config.vorticity > 0 ? [once('curl'), once('vorticity')] : []),
    ...(config.viscosity > 0
      ? [{ pass: 'diffuse' as const, iterations: VISCOSITY_ITERATIONS }]
      : []),
    once('divergence'),
    once('pressure-decay'),
    { pass: 'pressure', iterations: config.pressureIterations },
    once('gradient-subtract'),
    once('advect-velocity'),
    once('advect-dye'),
  ];
}

/**
 * The viscosity's weight of the neighbours in one Jacobi iteration of the
 * implicit diffusion, for a step of `dt` seconds: 0 is none, 1 strong.
 */
export function viscosityWeight(viscosity: number, dt: number): number {
  return viscosity * VISCOSITY_SCALE * dt;
}

/** Diffusion per second, in grid cells squared, at viscosity 1. */
const VISCOSITY_SCALE = 120;

function once(pass: FluidPass): PlannedPass {
  return { pass, iterations: 1 };
}
