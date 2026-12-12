import { DEFAULT_FLUID_LOOK, FluidConfig, FluidLook } from './config';

/** A named look: every setting but the device's quality. */
export interface FluidPreset {
  readonly id: string;
  readonly name: string;
  readonly look: FluidLook;
}

/** The looks the simulation ships with; the first is the default. */
export const FLUID_PRESETS: readonly FluidPreset[] = [
  { id: 'ink', name: 'Ink', look: DEFAULT_FLUID_LOOK },
  {
    id: 'aurora',
    name: 'Aurora',
    look: {
      ...DEFAULT_FLUID_LOOK,
      palette: ['#00ff9c', '#00c2ff', '#8a2be2', '#ff4fd8'],
      colorCycleSpeed: 0.25,
      background: '#020617',
      shading: false,
      vorticity: 12,
      velocityDissipation: 0.1,
      dyeDissipation: 0.35,
      splatRadius: 0.45,
      splatForce: 3500,
      ambientSplatRate: 0.6,
    },
  },
  {
    id: 'lava',
    name: 'Lava',
    look: {
      ...DEFAULT_FLUID_LOOK,
      palette: ['#ff2a00', '#ff7b00', '#ffc400', '#b30000'],
      colorCycleSpeed: 0.3,
      brightness: 1.2,
      background: '#120200',
      shading: true,
      vorticity: 6,
      viscosity: 0.6,
      velocityDissipation: 0.6,
      dyeDissipation: 0.4,
      splatRadius: 0.5,
      splatForce: 4000,
      ambientSplatRate: 0.4,
    },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    look: {
      ...DEFAULT_FLUID_LOOK,
      palette: ['#003f88', '#00a6fb', '#0582ca', '#b9fbff'],
      colorCycleSpeed: 0.2,
      background: '#00111f',
      shading: true,
      vorticity: 22,
      velocityDissipation: 0.25,
      dyeDissipation: 0.6,
      splatRadius: 0.35,
    },
  },
  {
    id: 'neon',
    name: 'Neon',
    look: {
      ...DEFAULT_FLUID_LOOK,
      colorMode: 'rainbow',
      colorCycleSpeed: 1.2,
      brightness: 1.4,
      background: '#000000',
      shading: false,
      vorticity: 50,
      velocityDissipation: 0.15,
      dyeDissipation: 1.4,
      splatRadius: 0.15,
      splatForce: 9000,
      ambientSplatRate: 0.5,
    },
  },
  {
    id: 'smoke',
    name: 'Smoke',
    look: {
      ...DEFAULT_FLUID_LOOK,
      colorMode: 'single',
      palette: ['#c8ccd4'],
      colorCycleSpeed: 0,
      brightness: 0.8,
      background: '#111318',
      shading: true,
      vorticity: 35,
      velocityDissipation: 0.3,
      dyeDissipation: 0.8,
      splatRadius: 0.3,
      splatForce: 5000,
      ambientSplatRate: 0.2,
    },
  },
  {
    id: 'calm',
    name: 'Calm background',
    look: {
      ...DEFAULT_FLUID_LOOK,
      palette: ['#3a0ca3', '#4361ee', '#4cc9f0', '#7209b7'],
      colorCycleSpeed: 0.1,
      brightness: 0.7,
      background: '#03001c',
      shading: false,
      vorticity: 8,
      velocityDissipation: 0.05,
      dyeDissipation: 0.15,
      splatRadius: 0.6,
      splatForce: 2000,
      ambientSplatRate: 1.2,
    },
  },
];

/** The preset of `id`, undefined for an unknown one. */
export function findFluidPreset(id: string): FluidPreset | undefined {
  return FLUID_PRESETS.find((preset) => preset.id === id);
}

/** `config` with the look of `preset`, keeping the device's quality. */
export function applyFluidPreset(
  config: FluidConfig,
  preset: FluidPreset
): FluidConfig {
  return {
    ...preset.look,
    simResolution: config.simResolution,
    dyeResolution: config.dyeResolution,
    maxPixelRatio: config.maxPixelRatio,
  };
}
