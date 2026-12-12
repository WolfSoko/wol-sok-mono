export { randomSplat, AmbientSplats } from './lib/ambient-splats';
export {
  backendLabel,
  backendOrder,
  FLUID_BACKEND_PREFERENCES,
  FluidUnsupportedError,
} from './lib/backend';
export type {
  FluidBackend,
  FluidBackendFactory,
  FluidBackendKind,
  FluidBackendPreference,
  FluidSizes,
} from './lib/backend';
export { hueToRgb, isHexColor, parseHexColor, toHexColor } from './lib/color';
export type { Rgb } from './lib/color';
export {
  DEFAULT_FLUID_CONFIG,
  DEFAULT_FLUID_LOOK,
  defaultFluidConfig,
  detectFluidDevice,
  DYE_RESOLUTIONS,
  FLUID_COLOR_MODES,
  FLUID_RANGES,
  isLowPowerDevice,
  MAX_PALETTE_COLORS,
  normalizeFluidConfig,
  qualityDefaults,
  SIM_RESOLUTIONS,
} from './lib/config';
export type {
  FluidColorMode,
  FluidConfig,
  FluidDevice,
  FluidDyeResolution,
  FluidLook,
  FluidNumberKey,
  FluidQuality,
  FluidSimResolution,
  NumberRange,
} from './lib/config';
export {
  createFluidSimulation,
  FLUID_BACKEND_FACTORIES,
} from './lib/create-fluid-simulation';
export type { CreateFluidSimulationOptions } from './lib/create-fluid-simulation';
export { FluidSimulation, MAX_STEP_SECONDS } from './lib/fluid-simulation';
export type {
  FluidSimulationOptions,
  FluidStats,
  FrameScheduler,
} from './lib/fluid-simulation';
export { attachPointerInput, PointerTracker } from './lib/pointer-input';
export type { PointerSample, SplatSink } from './lib/pointer-input';
export {
  applyFluidPreset,
  FLUID_PRESETS,
  findFluidPreset,
} from './lib/presets';
export type { FluidPreset } from './lib/presets';
export type { SplatRequest } from './lib/splats';
