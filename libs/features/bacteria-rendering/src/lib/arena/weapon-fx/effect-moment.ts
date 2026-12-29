import { type ActiveEffect, clamp } from '@wolsok/feat-shared-bacteria-engine';
import { type Color, copyColor } from '../marks';

/** Seconds an effect takes to fade in, and to fade out at its end. */
const FADE_IN_SEC = 0.3;
const FADE_OUT_SEC = 0.6;

/** An effect acting, as its look sees it in one frame. */
export interface EffectMoment {
  x: number;
  y: number;
  radius: number;
  /** The same all the effect's life, for its layout. */
  seed: number;
  /** How visible it is, 0 to 1. */
  fade: number;
  /** Seconds since it started. */
  elapsedSec: number;
  /** The colour of the colony that fired it. */
  ownerColor: Color;
}

export function blankMoment(): EffectMoment {
  return {
    x: 0,
    y: 0,
    radius: 0,
    seed: 0,
    fade: 0,
    elapsedSec: 0,
    ownerColor: [0, 0, 0],
  };
}

/** Fills a moment from the engine's effect, so a frame allocates none. */
export function setMoment(
  moment: EffectMoment,
  effect: ActiveEffect,
  ownerColor: readonly number[]
): void {
  moment.x = effect.x;
  moment.y = effect.y;
  moment.radius = effect.radius;
  moment.seed = effectSeed(effect);
  moment.fade = effectFade(effect);
  moment.elapsedSec = Math.max(0, effect.durationSec - effect.remainingSec);
  copyColor(moment.ownerColor, ownerColor);
}

/**
 * How visible an effect is, 0 to 1: it fades in as it starts and out as it
 * ends. A strike acting at once is fully visible.
 */
export function effectFade(effect: ActiveEffect): number {
  if (effect.durationSec <= 0) {
    return 1;
  }
  const elapsed = effect.durationSec - effect.remainingSec;
  return clamp(
    Math.min(1, elapsed / FADE_IN_SEC, effect.remainingSec / FADE_OUT_SEC),
    0,
    1
  );
}

/** A small number the same for an effect all its life, for its layout. */
function effectSeed(effect: ActiveEffect): number {
  return (
    (Math.round(effect.x * 13) + Math.round(effect.y * 7) * 31 + effect.owner) |
    0
  );
}
