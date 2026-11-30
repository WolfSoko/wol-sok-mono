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
  /** removes the canvas and stops every observer at once */
  dispose(): void;
}

export interface LoadingWaveHooks {
  /** called whenever what draws the wave changes, `null` once nothing does */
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
      hooks.onRendererChange?.(kind);
    }
  );
  wave.setLoading(true);
  return {
    setLoading: (loading) => wave.setLoading(loading),
    setOptions: (next) => wave.setOptions(resolveOptions(next)),
    activeRenderer: () => activeRenderer,
    dispose: () => wave.dispose(),
  };
}

function resolveOptions(options?: Partial<LoadingWaveOptions>) {
  return resolveLoadingWaveOptions(DEFAULT_LOADING_WAVE_OPTIONS, options);
}
