import { sameRgb } from '../marks';

/** How a weapon's effect shades the bacteria of a colony. */
export type TintMode = 'toxin' | 'cryo' | 'shield' | 'bloom';

/** The order the WebGL painter numbers the tints in. */
export const TINT_MODES: readonly TintMode[] = [
  'toxin',
  'cryo',
  'shield',
  'bloom',
];

/** A weapon's effect on the look of the colonies in its circle. */
export interface ColonyTint {
  mode: TintMode;
  x: number;
  y: number;
  /** Cells - a shield's covers its whole colony. */
  radius: number;
  /** 0 to 1, with the effect's fade. */
  strength: number;
  /** The colour of the colony that fired it, RGBA. */
  ownerColor: readonly number[];
  /** True when it shades the owner's enemies, false for the owner's colony. */
  enemies: boolean;
}

/** True when the tint shades the colony drawn in that colour. */
export function tintApplies(
  tint: ColonyTint,
  colonyColor: readonly number[]
): boolean {
  const owners = sameRgb(tint.ownerColor, colonyColor);
  return tint.enemies ? !owners : owners;
}

/** The radius a shield's tint reaches - the whole colony, wherever it is. */
export const WHOLE_COLONY = 1e6;
