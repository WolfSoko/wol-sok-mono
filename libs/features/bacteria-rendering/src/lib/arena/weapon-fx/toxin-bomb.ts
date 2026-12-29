import { type Rgb, WEAPON_COLORS } from '../arena-theme';
import { hash, lerp, mix, smoothstep } from '../canvas-math';
import { copyColor } from '../marks';
import type { EffectMoment } from './effect-moment';
import type { LookContext, WeaponLook } from './weapon-look';
import { WHITE } from './whites';

// The main colour is the one the menus show the weapon in.
const TOXIC: Rgb = WEAPON_COLORS['toxin-bomb'];
const TOXIC_LIGHT: Rgb = [205, 255, 120];
const TOXIC_DARK: Rgb = [55, 125, 30];

export const TOXIN_BOMB_LOOK: WeaponLook = {
  burstColors: () => ({ core: TOXIC, light: TOXIC_LIGHT }),
  burstSparks: { look: 'spore', countFactor: 1 },
  acting: {
    tint: { mode: 'toxin', wholeColony: false },
    marks: cloudMarks,
  },
  aftermath: null,
};

/**
 * A churning green cloud over the enemy: soft puffs drifting round in
 * it, bubbles swelling and popping, spores drifting off.
 */
function cloudMarks(effect: EffectMoment, ctx: LookContext): void {
  const { x, y, seed, fade, elapsedSec } = effect;
  const { unit, timeSec: t } = ctx;
  const grow = smoothstep(0, 0.45, elapsedSec);
  const radius = effect.radius * (0.55 + 0.5 * grow);

  const cloud = ctx.over.add('field', x, y, radius, TOXIC, 0.85 * fade);
  cloud.weapon = 'toxin-bomb';
  copyColor(cloud.color2, TOXIC_DARK);
  cloud.timeSec = t;
  cloud.growth = grow;

  for (let i = 0; i < 8; i++) {
    const turn = i % 2 === 0 ? 1 : -1;
    const angle =
      hash(i, seed, 1) * Math.PI * 2 +
      t * (0.25 + 0.2 * hash(i, seed, 2)) * turn;
    const distance =
      radius * (0.15 + 0.5 * hash(i, seed, 3)) +
      Math.sin(t * 0.9 + i) * radius * 0.06;
    ctx.over.add(
      'glow',
      x + Math.cos(angle) * distance,
      y + Math.sin(angle) * distance,
      radius * (0.32 + 0.1 * Math.sin(t * 1.2 + i * 1.7)),
      mix(TOXIC, TOXIC_LIGHT, hash(i, seed, 4) * 0.6),
      0.28 * fade
    );
  }

  for (let i = 0; i < 7; i++) {
    const period = 0.9 + 0.6 * hash(i, seed, 5);
    const phase = t / period + hash(i, seed, 6);
    const cycle = Math.floor(phase);
    const p = phase - cycle;
    const angle = hash(i, cycle, seed) * Math.PI * 2;
    const distance = Math.sqrt(hash(cycle, i, seed + 1)) * radius * 0.8;
    const bx = x + Math.cos(angle) * distance;
    const by = y + Math.sin(angle) * distance;
    const full = (1.6 + hash(cycle, i, seed + 2)) * unit;
    if (p < 0.8) {
      const size = lerp(0.3, 1, p / 0.8) * full;
      const bubble = ctx.over.add('ellipse', bx, by, size, TOXIC, 0.6 * fade);
      bubble.size = size;
      copyColor(bubble.color2, TOXIC_LIGHT);
      bubble.angle = -Math.PI / 2;
      const shine = ctx.over.add(
        'ellipse',
        bx - size * 0.35,
        by - size * 0.38,
        size * 0.32,
        WHITE,
        0.55 * fade
      );
      shine.size = size * 0.22;
      shine.angle = -0.6;
    } else {
      const pop = (p - 0.8) / 0.2;
      const ring = ctx.light.add(
        'ring',
        bx,
        by,
        full * (1 + pop),
        TOXIC_LIGHT,
        (1 - pop) * 0.8 * fade
      );
      ring.size = 0.45 * unit;
    }
  }

  const rim = ctx.light.add(
    'ring',
    x,
    y,
    radius * (1 + 0.02 * Math.sin(t * 3)),
    TOXIC_LIGHT,
    0.22 * fade
  );
  rim.size = unit;

  for (let n = ctx.particles.emitCount(36, ctx.deltaSec); n > 0; n--) {
    const [sx, sy] = ctx.particles.pointIn(x, y, radius);
    const away = Math.atan2(sy - y, sx - x);
    const speed = (3 + ctx.random() * 5) * unit;
    const spore = ctx.particles.spawn(
      'spore',
      sx,
      sy,
      Math.cos(away) * speed,
      Math.sin(away) * speed - 3 * unit,
      1.2 + ctx.random(),
      (0.5 + ctx.random() * 0.5) * unit,
      TOXIC_LIGHT
    );
    if (spore != null) {
      spore.ay = 1.5 * unit;
    }
  }
}
