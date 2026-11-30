/*
 * Public API Surface of @wolsok/loading-wave
 */
export { LoadingWaveDirective } from './angular/loading-wave.directive';
export { LoadingWaveSpinnerComponent } from './angular/loading-wave-spinner.component';
export {
  LOADING_WAVE_OPTIONS,
  provideLoadingWave,
} from './angular/provide-loading-wave';
export { DEFAULT_LOADING_WAVE_OPTIONS } from './core/loading-wave-options';
export type { Autoscale, WaveOrigin } from './core/wave-model';
export type {
  AfterLoading,
  LoadingWaveOptions,
  ResolvedLoadingWaveOptions,
  WaveRendererPreference,
} from './core/loading-wave-options';
export type { WaveRendererKind } from './core/renderer';
export type {
  LoadingWaveShader,
  ShaderUniforms,
  ShaderUniformValue,
} from './core/webgl/loading-wave-shader';
export { rippleShader } from './core/webgl/shaders/ripple.shader';
