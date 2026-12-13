import { FluidNumberKey } from '@wolsok/feat-shared-fluid-sim';

/** A slider for one number setting. */
export interface SliderControl {
  readonly key: FluidNumberKey;
  readonly label: string;
}

export const COLOR_SLIDERS: readonly SliderControl[] = [
  { key: 'brightness', label: 'Brightness' },
  { key: 'colorCycleSpeed', label: 'Colour cycle speed' },
];

export const FLUID_SLIDERS: readonly SliderControl[] = [
  { key: 'vorticity', label: 'Vorticity (swirls)' },
  { key: 'viscosity', label: 'Viscosity' },
  { key: 'velocityDissipation', label: 'Motion fade per second' },
  { key: 'dyeDissipation', label: 'Dye fade per second' },
  { key: 'pressure', label: 'Pressure kept' },
  { key: 'pressureIterations', label: 'Pressure iterations' },
];

export const INTERACTION_SLIDERS: readonly SliderControl[] = [
  { key: 'splatRadius', label: 'Splat radius' },
  { key: 'splatForce', label: 'Splat force' },
  { key: 'ambientSplatRate', label: 'Ambient splats per second' },
];

export const QUALITY_SLIDERS: readonly SliderControl[] = [
  { key: 'maxPixelRatio', label: 'Max pixel ratio' },
];

/** A setting's value as the slider shows it: steps below 1 with two decimals. */
export function formatSetting(value: number, step: number): string {
  return step < 1 ? value.toFixed(2) : String(Math.round(value));
}
