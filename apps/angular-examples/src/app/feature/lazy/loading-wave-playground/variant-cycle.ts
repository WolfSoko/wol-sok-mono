import { LoadingWaveShader, rippleShader } from '@wolsok/loading-wave';
import {
  circuitTracesShader,
  dataBusShader,
  dieScanShader,
  signalTraceShader,
  sparkFrontShader,
} from '@wolsok/loading-wave/shaders';

/** a built-in shader, by the name and entry point it is exported from */
export interface ShaderChoice {
  readonly name: string;
  readonly label: string;
  readonly shader: LoadingWaveShader;
  readonly entryPoint: string;
}

const MAIN_ENTRY = '@wolsok/loading-wave';
const SHADERS_ENTRY = '@wolsok/loading-wave/shaders';

/** the variants of the wave the playground offers, in the picker's order */
export const SHADER_CHOICES: readonly ShaderChoice[] = [
  {
    name: 'rippleShader',
    label: 'Ripple',
    shader: rippleShader,
    entryPoint: MAIN_ENTRY,
  },
  {
    name: 'circuitTracesShader',
    label: 'Circuit traces',
    shader: circuitTracesShader,
    entryPoint: SHADERS_ENTRY,
  },
  {
    name: 'dataBusShader',
    label: 'Data bus',
    shader: dataBusShader,
    entryPoint: SHADERS_ENTRY,
  },
  {
    name: 'dieScanShader',
    label: 'Die scan',
    shader: dieScanShader,
    entryPoint: SHADERS_ENTRY,
  },
  {
    name: 'signalTraceShader',
    label: 'Signal trace',
    shader: signalTraceShader,
    entryPoint: SHADERS_ENTRY,
  },
  {
    name: 'sparkFrontShader',
    label: 'Spark front',
    shader: sparkFrontShader,
    entryPoint: SHADERS_ENTRY,
  },
];

/** the pick of one's own fragment; every other pick names a built-in shader */
export const CUSTOM_PICK = 'custom';

/** how long the cycle shows each variant, in milliseconds */
export const VARIANT_CYCLE_MS = 4000;

/**
 * the built-in shader the cycle shows after `current`: the next in the
 * picker's order, the first again after the last; the cycle never picks the
 * custom fragment, so from it (or a name it does not know) it starts at the
 * first
 */
export function nextVariant(current: string): string {
  const index = SHADER_CHOICES.findIndex((choice) => choice.name === current);
  return SHADER_CHOICES[(index + 1) % SHADER_CHOICES.length].name;
}
