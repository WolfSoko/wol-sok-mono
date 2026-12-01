/*
 * Public API Surface of @wolsok/loading-wave: the Angular directive and
 * spinner. They import the framework-free core by its entry name, never by
 * a relative path, so the core is bundled once (#3314).
 */
export { LoadingWaveDirective } from './angular/loading-wave.directive';
export { LoadingWaveSpinnerComponent } from './angular/loading-wave-spinner.component';
export {
  LOADING_WAVE_OPTIONS,
  provideLoadingWave,
} from './angular/provide-loading-wave';
export {
  DEFAULT_LOADING_WAVE_OPTIONS,
  rippleShader,
} from '@wolsok/loading-wave/core';
export type {
  AfterLoading,
  Autoscale,
  LoadingWaveOptions,
  LoadingWaveShader,
  ResolvedLoadingWaveOptions,
  ShaderUniforms,
  ShaderUniformValue,
  WaveOrigin,
  WaveRendererKind,
  WaveRendererPreference,
} from '@wolsok/loading-wave/core';
