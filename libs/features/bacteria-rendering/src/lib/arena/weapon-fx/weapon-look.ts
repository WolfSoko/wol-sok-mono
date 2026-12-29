import type { WeaponFire } from '@wolsok/feat-shared-bacteria-engine';
import type { Rgb } from '../arena-theme';
import type { Color, MarkLayer } from '../marks';
import type { TintMode } from './colony-tint';
import type { EffectMoment } from './effect-moment';
import type { ParticleLook } from './particle-marks';
import type { Particles } from './particles';

/** What a look draws with: the layers, the particles and the frame's clock. */
export interface LookContext {
  /** Between the floor and the colonies. */
  readonly ground: MarkLayer;
  /** Over the colonies. */
  readonly over: MarkLayer;
  /** Added over everything as light. */
  readonly light: MarkLayer;
  readonly particles: Particles;
  /** Cells per base cell. */
  readonly unit: number;
  /** The effects' own randomness - never the engine's. */
  readonly random: () => number;
  /** The clock of the frame and its length, set anew for each. */
  timeSec: number;
  deltaSec: number;
}

/** The two colours a weapon bursts in. */
export interface BurstColors {
  core: Rgb;
  light: Rgb;
}

/** The sparks a burst throws. */
export interface BurstSparks {
  /** How every other one looks - the rest are plain sparks. */
  look: ParticleLook;
  /** How many, as a factor on what every weapon throws. */
  countFactor: number;
}

/** The look of a weapon while its effect acts. */
export interface ActingLook {
  tint: {
    mode: TintMode;
    /** True when it shades its whole colony, not only the circle. */
    wholeColony: boolean;
  };
  marks(effect: EffectMoment, ctx: LookContext): void;
}

/** What a weapon that was fired leaves in view, seconds old. */
export interface Trail {
  x: number;
  y: number;
  radius: number;
  ownerColor: Color;
  age: number;
}

/** The look of a weapon that goes on after its fire, not with its effect. */
export interface Aftermath {
  durationSec: number;
  /** Throws the particles it starts with. */
  start(fire: WeaponFire, ownerColor: Rgb, ctx: LookContext): void;
  marks(trail: Trail, ctx: LookContext): void;
}

/** Everything one weapon looks like. */
export interface WeaponLook {
  burstColors(ownerColor: Rgb): BurstColors;
  burstSparks: BurstSparks;
  /** null for a weapon that acts for one frame only. */
  acting: ActingLook | null;
  /** null for a weapon that is gone once its burst is over. */
  aftermath: Aftermath | null;
}
