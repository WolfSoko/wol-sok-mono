import type { WeaponId } from '@wolsok/feat-shared-bacteria-engine';
import { AGAR_BLOOM_LOOK } from './agar-bloom';
import { BIOFILM_SHIELD_LOOK } from './biofilm-shield';
import { CRYO_PULSE_LOOK } from './cryo-pulse';
import { PHAGE_STRIKE_LOOK } from './phage-strike';
import { TOXIN_BOMB_LOOK } from './toxin-bomb';
import type { WeaponLook } from './weapon-look';

/** What each weapon looks like - a new weapon owes its look here. */
export const WEAPON_LOOKS: Readonly<Record<WeaponId, WeaponLook>> = {
  'toxin-bomb': TOXIN_BOMB_LOOK,
  'cryo-pulse': CRYO_PULSE_LOOK,
  'phage-strike': PHAGE_STRIKE_LOOK,
  'agar-bloom': AGAR_BLOOM_LOOK,
  'biofilm-shield': BIOFILM_SHIELD_LOOK,
};
