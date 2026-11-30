/*
 * Public API Surface of @wolsok/loading-wave/core: the wave without any
 * framework, for a page before Angular has loaded (or without Angular at
 * all). The Angular directive and spinner of `@wolsok/loading-wave` run on
 * this same entry, so an app that uses both loads it once.
 */
export { startLoadingWave } from './start-loading-wave';
export type { LoadingWaveHandle, LoadingWaveHooks } from './start-loading-wave';
export {
  DEFAULT_LOADING_WAVE_OPTIONS,
  loadingWaveSpinnerOptions,
  resolveLoadingWaveOptions,
} from './loading-wave-options';
export type {
  AfterLoading,
  LoadingWaveOptions,
  ResolvedLoadingWaveOptions,
  WaveRendererPreference,
} from './loading-wave-options';
export type { Autoscale, WaveOrigin } from './wave-model';
export type { WaveRendererKind } from './renderer';
export type { WaveEnvironment } from './wave-environment';
export type {
  LoadingWaveShader,
  ShaderUniforms,
  ShaderUniformValue,
} from './webgl/loading-wave-shader';
export { rippleShader } from './webgl/shaders/ripple.shader';
