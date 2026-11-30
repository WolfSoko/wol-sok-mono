import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import {
  LoadingWaveHandle,
  LoadingWaveOptions,
  resolveLoadingWaveOptions,
  startLoadingWave,
  WaveEnvironment,
  WaveRendererKind,
} from '@wolsok/loading-wave/core';
import { LOADING_WAVE_OPTIONS } from './provide-loading-wave';

/** the browser APIs the wave runs on; specs replace them, unset the host's window */
export const LOADING_WAVE_ENVIRONMENT = new InjectionToken<WaveEnvironment>(
  'LOADING_WAVE_ENVIRONMENT'
);

/**
 * Lays a calm loading wave behind the host's content: a grid of dots that a
 * curved wave front lights again and again while `wsLoadingWave` is true.
 *
 * ```html
 * <section [wsLoadingWave]="loading()" [wsLoadingWaveOptions]="{ afterLoading: 'keep' }">
 * ```
 *
 * Runs only in the browser, never on the server.
 */
@Directive({
  selector: '[wsLoadingWave]',
  exportAs: 'wsLoadingWave',
})
export class LoadingWaveDirective {
  /** whether the host is loading */
  public readonly wsLoadingWave = input(false, {
    transform: booleanAttribute,
  });
  /** overrides the app-wide options (`provideLoadingWave`) for this host */
  public readonly wsLoadingWaveOptions = input<Partial<LoadingWaveOptions>>();

  private readonly activeRendererState = signal<WaveRendererKind | null>(null);
  /** what draws the effect right now, `null` while nothing shows */
  public readonly activeRenderer = this.activeRendererState.asReadonly();

  public constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const defaults = inject(LOADING_WAVE_OPTIONS);
    const environment =
      inject(LOADING_WAVE_ENVIRONMENT, { optional: true }) ?? undefined;
    const rendered = signal(false);
    let wave: LoadingWaveHandle | undefined;
    let appliedOptions = '';

    afterNextRender(() => rendered.set(true));
    inject(DestroyRef).onDestroy(() => wave?.dispose());

    effect(() => {
      if (!rendered()) {
        return;
      }
      const options = resolveLoadingWaveOptions(
        defaults,
        this.wsLoadingWaveOptions()
      );
      const loading = this.wsLoadingWave();
      untracked(() => {
        const optionsKey = JSON.stringify(options);
        if (wave == null) {
          // nothing shows before loading first starts
          if (loading) {
            wave = startLoadingWave(host, options, {
              environment,
              onRendererChange: (kind) => this.activeRendererState.set(kind),
            });
          }
        } else {
          if (optionsKey !== appliedOptions) {
            wave.setOptions(options);
          }
          wave.setLoading(loading);
        }
        appliedOptions = optionsKey;
      });
    });
  }
}
