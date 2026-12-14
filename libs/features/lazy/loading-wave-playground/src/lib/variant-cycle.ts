import { SHADER_CHOICES } from './shader-choices';

/** how long the cycle shows each variant, in milliseconds */
export const VARIANT_CYCLE_MS = 4000;

/**
 * the variant the cycle shows after `current`: the next built-in shader or
 * example in the picker's order, the first again after the last; the cycle
 * never picks the custom fragment, so from it (or a name it does not know)
 * it starts at the first
 */
export function nextVariant(current: string): string {
  const index = SHADER_CHOICES.findIndex((choice) => choice.name === current);
  return SHADER_CHOICES[(index + 1) % SHADER_CHOICES.length].name;
}
