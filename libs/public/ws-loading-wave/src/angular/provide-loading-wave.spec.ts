import { TestBed } from '@angular/core/testing';
import { DEFAULT_LOADING_WAVE_OPTIONS } from '../core/loading-wave-options';
import { rippleShader } from '../core/webgl/shaders/ripple.shader';
import {
  LOADING_WAVE_OPTIONS,
  provideLoadingWave,
} from './provide-loading-wave';

describe('provideLoadingWave', () => {
  it('defaults to hiding the dots, the auto renderer and the video look', () => {
    expect(TestBed.inject(LOADING_WAVE_OPTIONS)).toEqual({
      afterLoading: 'hide',
      dotSpacing: 28,
      dotSize: 1.5,
      sweepMs: 1600,
      autoscale: true,
      origin: 'left',
      renderer: 'auto',
      frontRoundness: 0.5,
      shader: rippleShader,
    });
  });

  it('takes app-wide defaults from provideLoadingWave', () => {
    TestBed.configureTestingModule({
      providers: [provideLoadingWave({ afterLoading: 'keep', color: 'red' })],
    });
    expect(TestBed.inject(LOADING_WAVE_OPTIONS)).toEqual({
      ...DEFAULT_LOADING_WAVE_OPTIONS,
      afterLoading: 'keep',
      color: 'red',
    });
  });
});
