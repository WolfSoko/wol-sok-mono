import { InjectionToken, Provider } from '@angular/core';
import {
  DEFAULT_LOADING_WAVE_OPTIONS,
  LoadingWaveOptions,
  resolveLoadingWaveOptions,
} from '../core/loading-wave-options';

export const LOADING_WAVE_OPTIONS = new InjectionToken<LoadingWaveOptions>(
  'LOADING_WAVE_OPTIONS',
  { providedIn: 'root', factory: () => DEFAULT_LOADING_WAVE_OPTIONS }
);

/** sets app-wide defaults; the directive's own options still win */
export function provideLoadingWave(
  options: Partial<LoadingWaveOptions>
): Provider {
  return {
    provide: LOADING_WAVE_OPTIONS,
    useValue: resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, options),
  };
}
