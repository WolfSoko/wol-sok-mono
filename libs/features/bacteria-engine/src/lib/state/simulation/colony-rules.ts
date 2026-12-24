import { EvolvedTraits } from './evolution';
import { ColonyTraits, GameBalance, PLAIN_TRAITS } from './game-balance';
import { isBoosted, Player } from '../match/player.model';

/**
 * How a colony plays a frame, alike on the CPU and the GPU simulation: how
 * hard it presses, how likely it divides, and how far and keenly it heads
 * for its crosshair. Shared by `cpu/` and `grid/`, whose `GridWar` hands the
 * rules on to the GPU simulation; re-exported by `bacteria-simulation.ts`.
 */

/** How hard a colony's bacteria press this frame - its boost and traits. */
export function attackOf(
  balance: GameBalance,
  traits: ColonyTraits,
  boosted: boolean
): number {
  return traits.attackFactor * (boosted ? balance.boostAttackFactor : 1);
}

/** A bacterium's chance to divide this frame, before ground and room. */
export function divideChanceOf(
  balance: GameBalance,
  traits: ColonyTraits,
  deltaTimeSec: number
): number {
  return balance.divideChancePerSec * traits.divideFactor * deltaTimeSec;
}

/** How a colony heads for its crosshair this frame - see {@link colonyIntent}. */
export interface ColonyIntent {
  aggression: number;
  /** The cells it travels, as a plain colony does. */
  steps: number;
  /**
   * The part of a cell more its flagella make it travel - 0 without. A
   * few percent of a step would be lost to the rounding, so the simulations
   * carry it on from frame to frame (see {@link paceSteps}).
   */
  extraSteps: number;
}

/**
 * How a colony heads for its crosshair this frame: how keen it is to hunt
 * and how many cells it travels - null while it aims at nothing.
 */
export function colonyIntent(
  target: Player | null | undefined,
  balance: GameBalance,
  deltaTimeSec: number,
  traits: EvolvedTraits = PLAIN_TRAITS
): ColonyIntent | null {
  if (target == null || isNaN(target.x) || isNaN(target.y)) {
    return null;
  }
  const boosted = isBoosted(target);
  const speed = boosted
    ? target.maxSpeed * balance.boostSpeedFactor
    : target.maxSpeed;
  return {
    aggression: boosted ? balance.boostAggression : balance.aggression,
    steps: Math.max(1, Math.round(speed * deltaTimeSec)),
    extraSteps: speed * ((traits.speedFactor ?? 1) - 1) * deltaTimeSec,
  };
}

/**
 * The cells a colony travels this frame: a plain colony's, and the whole
 * ones its flagella have made up by now - what is left over is carried in
 * `paces`, by colony. A plain colony's pace never moves.
 */
export function paceSteps(
  intent: ColonyIntent,
  paces: number[] | Float64Array,
  index: number
): number {
  if (intent.extraSteps === 0) {
    return intent.steps;
  }
  const pace = (paces[index] ?? 0) + intent.extraSteps;
  const whole = Math.floor(pace);
  paces[index] = pace - whole;
  return Math.max(1, intent.steps + whole);
}

/**
 * The most cells a colony may travel in a frame: boosted, and with the
 * whole step its flagella add now and then (see {@link paceSteps}).
 */
export function maxSteps(
  target: Player,
  balance: GameBalance,
  deltaTimeSec: number,
  traits: EvolvedTraits = PLAIN_TRAITS
): number {
  const steps = target.maxSpeed * balance.boostSpeedFactor * deltaTimeSec;
  const flagella = Math.max(0, (traits.speedFactor ?? 1) - 1);
  return Math.max(1, Math.round(steps) + Math.ceil(steps * flagella));
}
