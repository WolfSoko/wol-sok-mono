import { type Rgb, WEAPON_COLORS } from '../arena-theme';
import { hash, smoothstep } from '../canvas-math';
import { copyColor } from '../marks';
import type { EffectMoment } from './effect-moment';
import type { LookContext, WeaponLook } from './weapon-look';

// The main colour is the one the menus show the weapon in.
const GOLD: Rgb = WEAPON_COLORS['agar-bloom'];
const GOLD_DEEP: Rgb = [232, 140, 28];
const GOLD_LIGHT: Rgb = [255, 236, 160];
const GOLD_PALE: Rgb = [255, 250, 215];
const GOLD_SHIMMER: Rgb = [255, 200, 90];

/** The bloom's two whorls of petals: petals, length, width, base, tip, offset. */
const WHORLS: readonly (readonly [number, number, number, Rgb, Rgb, number])[] =
  [
    [8, 0.7, 0.2, GOLD_DEEP, GOLD_LIGHT, 0],
    [6, 0.42, 0.24, GOLD, GOLD_PALE, Math.PI / 6],
  ];

export const AGAR_BLOOM_LOOK: WeaponLook = {
  burstColors: () => ({ core: GOLD, light: GOLD_LIGHT }),
  burstSparks: { look: 'spark', countFactor: 1 },
  acting: {
    tint: { mode: 'bloom', wholeColony: false },
    marks: bloomMarks,
  },
  aftermath: null,
};

/**
 * Golden agar unfurling from the centre in two whorls of petals, a warm
 * shimmer over it, motes rising off it.
 */
function bloomMarks(effect: EffectMoment, ctx: LookContext): void {
  const { x, y, radius, fade, elapsedSec } = effect;
  const { unit, timeSec: t } = ctx;
  const grow = smoothstep(0, 1.1, elapsedSec);
  const turn = hash(effect.seed, 1, 9) * Math.PI;

  const agar = ctx.ground.add('field', x, y, radius * 1.05, GOLD, 0.75 * fade);
  agar.weapon = 'agar-bloom';
  copyColor(agar.color2, GOLD_LIGHT);
  agar.timeSec = t;
  agar.growth = grow;

  for (const [petals, reach, width, base, tip, offset] of WHORLS) {
    for (let i = 0; i < petals; i++) {
      const angle = turn + offset + (i / petals) * Math.PI * 2 + t * 0.06;
      const length =
        radius * reach * grow * (0.9 + 0.1 * Math.sin(t * 1.5 + i));
      const petal = ctx.ground.add(
        'ellipse',
        x + Math.cos(angle) * length * 0.5,
        y + Math.sin(angle) * length * 0.5,
        length * 0.5,
        base,
        0.55 * fade
      );
      petal.size = length * width;
      petal.angle = angle;
      copyColor(petal.color2, tip);
    }
  }
  ctx.ground.add('glow', x, y, radius * 0.24 * grow, GOLD_PALE, 0.7 * fade);
  ctx.light.add(
    'glow',
    x,
    y,
    radius,
    GOLD_SHIMMER,
    0.13 * fade * (0.7 + 0.3 * Math.sin(t * 2.4))
  );

  for (let n = ctx.particles.emitCount(28, ctx.deltaSec); n > 0; n--) {
    const [sx, sy] = ctx.particles.pointIn(x, y, radius * Math.max(0.2, grow));
    const mote = ctx.particles.spawn(
      'mote',
      sx,
      sy,
      0,
      -(5 + ctx.random() * 8) * unit,
      1.3 + ctx.random() * 0.9,
      (0.5 + ctx.random() * 0.6) * unit,
      GOLD_LIGHT
    );
    if (mote != null) {
      mote.drag = 0.3;
    }
  }
}
