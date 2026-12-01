import { LoadingWaveShader } from '@wolsok/loading-wave';
import { auroraShader } from './aurora.shader';
import { firefliesShader } from './fireflies.shader';
import { inkBloomShader } from './ink-bloom.shader';
import { rainfallShader } from './rainfall.shader';

/** a shader of one's own, as a visitor could write it in the editor */
export interface ExampleShader {
  readonly name: string;
  readonly label: string;
  readonly shader: LoadingWaveShader;
}

/**
 * the playground's own example shaders, nature and paint where the built-in
 * ones are electronics and water
 */
export const EXAMPLE_SHADERS: readonly ExampleShader[] = [
  { name: 'auroraShader', label: 'Aurora', shader: auroraShader },
  { name: 'rainfallShader', label: 'Rainfall', shader: rainfallShader },
  { name: 'firefliesShader', label: 'Fireflies', shader: firefliesShader },
  { name: 'inkBloomShader', label: 'Ink bloom', shader: inkBloomShader },
];
