import { gameBalance } from '../lib/state/simulation/game-balance';
import { drawAt, frameSeed } from '../lib/state/simulation/gpu-int/draws';
import {
  createIntEffectUniforms,
  IntEffectUniforms,
  setIntEffect,
} from '../lib/state/simulation/gpu-int/int-effects';
import {
  createIntFrameUniforms,
  fillIntCombatUniforms,
  fillIntFrameUniforms,
} from '../lib/state/simulation/gpu-int/int-frame-uniforms';
import { IntGrid } from '../lib/state/simulation/gpu-int/int-reference';
import { IntTickInputs } from '../lib/state/simulation/gpu-int/int-tick';
import { intMatchUniforms } from '../lib/state/simulation/gpu-int/int-uniforms';
import { WEAPON_CODE } from '../lib/state/simulation/weapon-effects';
import { WALL_BIT, ZONE_CODE, ZONE_SHIFT } from '../lib/state/levels/zones';

/**
 * A crowded, irregular arena for the specs of the integer passes: its size
 * is no multiple of the coarse cell, four colonies crowd it with walls -
 * some under a bacterium -, every zone and every weapon effect, and each
 * texel channel holds a draw, so the edges, the caps and the records are
 * all in play.
 */
export const CROWDED = { width: 37, height: 23, cellSize: 8 } as const;

const { width: WIDTH, height: HEIGHT, cellSize: CELL_SIZE } = CROWDED;
const SEED = 0x5eed;
const match = intMatchUniforms(gameBalance);

/** A draw of the arena's own, apart from the passes' salts. */
const pick = (x: number, y: number, salt: number) =>
  drawAt(x, y, SEED, 1000 + salt);

export function crowdedArena(): IntGrid {
  const state = new Uint16Array(WIDTH * HEIGHT * 4);
  const mask = new Uint8Array(WIDTH * HEIGHT);
  const zones = [ZONE_CODE.ice, ZONE_CODE.heat, ZONE_CODE.agar];
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const cell = y * WIDTH + x;
      const ground = pick(x, y, 1) % 20;
      // A zone in bands, a wall here and there - some under a bacterium.
      const zone =
        x < 9 ? ZONE_CODE.antibiotic : zones[Math.floor(x / 10) % zones.length];
      mask[cell] = (zone << ZONE_SHIFT) | (ground === 0 ? WALL_BIT : 0);
      if (pick(x, y, 2) % 10 < 6) {
        const at = cell * 4;
        state[at] = 1 + (pick(x, y, 3) % 4);
        state[at + 1] = pick(x, y, 4) % 0x8000;
        state[at + 2] = pick(x, y, 5) % 0x400;
        state[at + 3] = pick(x, y, 6) % 0x100;
      }
    }
  }
  return { width: WIDTH, height: HEIGHT, state, mask };
}

/** One of each weapon's circles, hostile or not, on the crowded part. */
export function everyEffect(): IntEffectUniforms {
  const effects = createIntEffectUniforms();
  const circles = [
    { x: 12, y: 8, radius: 6, hostile: false, kind: 'cryo-pulse', owner: 1 },
    { x: 26, y: 14, radius: 7, hostile: true, kind: 'phage-strike', owner: 2 },
    { x: 6, y: 18, radius: 5, hostile: true, kind: 'toxin-bomb', owner: 3 },
    { x: 30, y: 4, radius: 8, hostile: false, kind: 'agar-bloom', owner: 4 },
  ] as const;
  circles.forEach(({ kind, ...circle }, index) =>
    setIntEffect(effects, index, { ...circle, kind: WEAPON_CODE[kind] })
  );
  effects.count = circles.length;
  return effects;
}

/** A tick's inputs: every colony moving, pellets, effects, two escape steps. */
export function crowdedInputs(tick: number): IntTickInputs {
  const frame = fillIntFrameUniforms(createIntFrameUniforms(), {
    targets: [WIDTH * 0.9, HEIGHT * 0.1, 2, HEIGHT - 2, WIDTH / 2, 0, 0, 0],
    aggression: [0.5, 0.9, 0.2, 0.7],
    divideChance: [0.4, 0.6, 0.3, 0.5],
    divideBudget: [40, 40, 40, 40],
  });
  fillIntCombatUniforms(
    frame,
    {
      attack: [1, 1.3, 0.8, 1.1],
      toughness: [1, 0.9, 1.2, 1],
      pellets: [5, 5, 1, 30, 20, 1, 18, 11, 0],
    },
    gameBalance.combatDrainPerSec,
    3
  );
  return {
    pass: {
      ...frame,
      steps: [3, 2, 1, 3],
      seed: frameSeed(SEED, tick),
      jitter: match.jitter,
      divideThreshold: match.divideThreshold,
      parentShare: match.parentShare,
      cellSize: CELL_SIZE,
      effects: everyEffect(),
    },
    combat: { frame, pelletRadius: gameBalance.nutrientRadius },
    match,
    moveSteps: 3,
    escapeSteps: 2,
  };
}
