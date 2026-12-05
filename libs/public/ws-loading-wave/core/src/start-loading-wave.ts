import { LoadingWave } from './loading-wave';
import {
  DEFAULT_LOADING_WAVE_OPTIONS,
  LoadingWaveOptions,
  resolveLoadingWaveOptions,
} from './loading-wave-options';
import type { WaveRendererKind } from './renderer';
import { browserWaveEnvironment, WaveEnvironment } from './wave-environment';

/** controls a wave `startLoadingWave` started */
export interface LoadingWaveHandle {
  /** `false` fades the wave out (`afterLoading`), `true` starts it again */
  setLoading(loading: boolean): void;
  /**
   * new options, laid over the defaults (not over the earlier options):
   * look, spacing and speed change in place, another renderer, shader or
   * `afterLoading` starts the wave over
   */
  setOptions(options?: Partial<LoadingWaveOptions>): void;
  /** what draws the wave right now, `null` while nothing shows */
  activeRenderer(): WaveRendererKind | null;
  /**
   * resolves once loading has ended and the fade-out has finished: with
   * `'hide'` the canvas is gone, with `'keep'` the dots rest; at once when
   * nothing draws. The end of a splash screen waits for this, not for
   * `onRendererChange(null)`, which a lost GPU context or a restart sends too
   */
  settled(): Promise<void>;
  /** removes the canvas and stops every observer at once */
  dispose(): void;
}

export interface LoadingWaveHooks {
  /**
   * called whenever what draws the wave changes, `null` once nothing does:
   * after the fade-out, but also when the GPU context is lost without a 2D
   * fallback and when new options restart the wave (`settled()` tells the
   * end of the fade-out)
   */
  readonly onRendererChange?: (kind: WaveRendererKind | null) => void;
  /** the browser APIs the wave runs on; unset, the host's window (for tests) */
  readonly environment?: WaveEnvironment;
}

/**
 * Starts the loading wave behind `host`'s content, without any framework:
 *
 * ```ts
 * const wave = startLoadingWave(document.getElementById('splash')!);
 * // … once loaded
 * wave.setLoading(false);
 * ```
 */
export function startLoadingWave(
  host: HTMLElement,
  options?: Partial<LoadingWaveOptions>,
  hooks: LoadingWaveHooks = {}
): LoadingWaveHandle {
  let activeRenderer: WaveRendererKind | null = null;
  const wave = new LoadingWave(
    host,
    resolveOptions(options),
    hooks.environment ?? browserWaveEnvironment(host.ownerDocument),
    (kind) => {
      activeRenderer = kind;
      notifyRendererChange(hooks, kind);
    }
  );
  wave.setLoading(true);
  return {
    setLoading: (loading) => wave.setLoading(loading),
    setOptions: (next) => wave.setOptions(resolveOptions(next)),
    activeRenderer: () => activeRenderer,
    settled: () => wave.settled(),
    dispose: () => wave.dispose(),
  };
}

/**
 * Calls the page's hook; a throw is reported, not passed on, so it never
 * leaves a canvas, an observer or `aria-busy` behind mid-start or mid-dispose.
 */
function notifyRendererChange(
  hooks: LoadingWaveHooks,
  kind: WaveRendererKind | null
): void {
  try {
    hooks.onRendererChange?.(kind);
  } catch (error) {
    reportHookError(error);
  }
}

/** the browser's uncaught-error path (`error` event, error trackers), else the console */
function reportHookError(error: unknown): void {
  if (typeof globalThis.reportError === 'function') {
    globalThis.reportError(error);
  } else {
    console.error(error);
  }
}

function resolveOptions(options?: Partial<LoadingWaveOptions>) {
  return resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, options);
}
