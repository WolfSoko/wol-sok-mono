import { LoadingWaveShader, rippleShader } from '@wolsok/loading-wave/core';
// types only: the shaders entry itself is loaded with `import()` and only
// when it is picked, so it never reaches the scripts loaded at start (#3278)
import type * as ShadersModule from '@wolsok/loading-wave/shaders';

/** the built-in shaders of `@wolsok/loading-wave/shaders`, by export name */
export type ShadersEntry = typeof ShadersModule;
type BuiltInShaderName = keyof ShadersEntry;

/** a variant of the wave the splash can show, by its export name */
export type SplashShaderName = 'rippleShader' | BuiltInShaderName;

/**
 * Every variant the splash rotates through: the core's ripple and each
 * export of the shaders entry (a spec keeps the list complete).
 */
export const SPLASH_SHADERS: readonly SplashShaderName[] = [
  'rippleShader',
  'circuitTracesShader',
  'dataBusShader',
  'dieScanShader',
  'signalTraceShader',
  'sparkFrontShader',
];

/**
 * One of the variants, picked by `random` (0 to 1) evenly among all but
 * `last`, the one shown on the load before (unknown or null: none).
 */
export function pickSplashShader(
  random: number,
  last: string | null
): SplashShaderName {
  const candidates = SPLASH_SHADERS.filter((name) => name !== last);
  const index = Math.min(
    Math.floor(random * candidates.length),
    candidates.length - 1
  );
  return candidates[index];
}

/**
 * The shader of `name`: the ripple at once, a built-in one from the shaders
 * entry `importShaders` loads, or the ripple again when that load fails.
 */
export async function loadSplashShader(
  name: SplashShaderName,
  importShaders: () => Promise<ShadersEntry>
): Promise<LoadingWaveShader> {
  if (name === 'rippleShader') {
    return rippleShader;
  }
  try {
    return (await importShaders())[name];
  } catch {
    // offline or a stale bundle: the splash still shows a wave
    return rippleShader;
  }
}
