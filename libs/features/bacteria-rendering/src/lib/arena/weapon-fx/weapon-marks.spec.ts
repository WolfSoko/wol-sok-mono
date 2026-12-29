import { createHash } from 'node:crypto';
import {
  type ActiveEffect,
  type WeaponFire,
  type WeaponId,
  WEAPONS,
} from '@wolsok/feat-shared-bacteria-engine';
import type { MarkLayer } from '../marks';
import { WeaponFx } from './weapon-fx';

/**
 * Pins what every weapon looks like: a fixed sequence per weapon, with a
 * digest of all its marks, tints and particles. A refactoring must leave the
 * snapshot alone; a look changed on purpose updates it with `-u`.
 */

const FRAMES_PER_SEC = 60;
const SEQUENCE_FRAMES = 240;
/** Short enough to tell when a look went off, long enough to stay readable. */
const BLOCK_FRAMES = 15;
const EFFECT_SEC = 3;
const SEATS = new Map<number, readonly number[]>([
  [1, [255, 140, 0, 255]],
  [2, [40, 120, 255, 255]],
]);

interface Shot {
  weapon: WeaponId;
  playerId: number;
  frame: number;
  isBot: boolean;
}

interface Block {
  frames: string;
  /** Marks laid out over the block, per layer. */
  ground: number;
  over: number;
  light: number;
  /** Particles flying at its end. */
  particles: number;
  digest: string;
}

function fireOf({ weapon, playerId, isBot }: Shot): WeaponFire {
  return {
    playerId,
    weapon,
    x: 100 * playerId,
    y: 60,
    radius: 18 + playerId,
    isBot,
  };
}

/** The effect of a shot in a frame - null before it and once it is over. */
function effectOf(shot: Shot, frame: number): ActiveEffect | null {
  const durationSec =
    WEAPONS.find(({ id }) => id === shot.weapon)?.durationSec === 0
      ? 0
      : EFFECT_SEC;
  const elapsedSec = (frame - shot.frame) / FRAMES_PER_SEC;
  if (elapsedSec < 0 || elapsedSec > durationSec) {
    return null;
  }
  const { x, y, radius } = fireOf(shot);
  return {
    weapon: shot.weapon,
    owner: shot.playerId,
    x,
    y,
    radius,
    remainingSec: durationSec - elapsedSec,
    durationSec,
  };
}

/** Rounded, so the last digits of a sine don't decide. */
function rounded(_key: string, value: unknown): unknown {
  return typeof value === 'number' ? Math.round(value * 1000) : value;
}

function marksOf(layer: MarkLayer): unknown[] {
  return Array.from({ length: layer.count }, (_, i) => {
    const { weapon, ...mark } = layer.at(i);
    // Only a field has a weapon; on any other mark it is left over from
    // the mark's last use.
    return mark.kind === 'field' ? { weapon, ...mark } : mark;
  });
}

function play(
  shots: readonly Shot[],
  { unit = 1, particleBudget = 200 } = {}
): Block[] {
  const effects = new WeaponFx(unit);
  const blocks: Block[] = [];
  for (let start = 0; start < SEQUENCE_FRAMES; start += BLOCK_FRAMES) {
    const digest = createHash('sha256');
    const count = { ground: 0, over: 0, light: 0 };
    for (let frame = start; frame < start + BLOCK_FRAMES; frame++) {
      effects.update({
        deltaTimeSec: 1 / FRAMES_PER_SEC,
        timeSec: frame / FRAMES_PER_SEC,
        reducedMotion: false,
        weaponFires: shots.filter((shot) => shot.frame === frame).map(fireOf),
        weaponEffects: shots
          .map((shot) => effectOf(shot, frame))
          .filter((effect) => effect !== null),
        seatColors: SEATS,
        particleBudget,
      });
      count.ground += effects.ground.count;
      count.over += effects.over.count;
      count.light += effects.light.count;
      digest.update(
        JSON.stringify(
          [
            marksOf(effects.ground),
            marksOf(effects.over),
            marksOf(effects.light),
            effects.tints,
            effects.particleCount,
          ],
          rounded
        )
      );
    }
    blocks.push({
      frames: `${start}-${start + BLOCK_FRAMES - 1}`,
      ...count,
      particles: effects.particleCount,
      digest: digest.digest('hex').slice(0, 16),
    });
  }
  return blocks;
}

describe('the marks of the weapons', () => {
  it.each(WEAPONS.map(({ id }) => id))('keeps the look of %s', (weapon) => {
    expect(
      play([{ weapon, playerId: 1, frame: 2, isBot: false }])
    ).toMatchSnapshot();
  });

  it('keeps the look of all weapons at once, by bots too, on a tight budget', () => {
    const shots = WEAPONS.flatMap(({ id }, i): Shot[] => [
      { weapon: id, playerId: 1, frame: 2 + i * 7, isBot: false },
      { weapon: id, playerId: 2, frame: 20 + i * 11, isBot: true },
    ]);

    expect(play(shots, { unit: 2, particleBudget: 90 })).toMatchSnapshot();
  });
});
