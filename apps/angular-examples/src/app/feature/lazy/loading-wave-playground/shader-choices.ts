import { LoadingWaveShader, rippleShader } from '@wolsok/loading-wave';
import {
  circuitTracesShader,
  dataBusShader,
  dieScanShader,
  signalTraceShader,
  sparkFrontShader,
} from '@wolsok/loading-wave/shaders';
import { EXAMPLE_SHADERS } from './example-shaders';

/**
 * a variant of the wave: a built-in shader, by the name and entry point it is
 * exported from, or one of the playground's examples, which has no entry
 * point
 */
export interface ShaderChoice {
  readonly name: string;
  readonly label: string;
  readonly shader: LoadingWaveShader;
  readonly entryPoint?: string;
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
  ...EXAMPLE_SHADERS,
];

/** the pick of one's own fragment; every other pick names a listed variant */
export const CUSTOM_PICK = 'custom';
