import { type Rgb, WEAPON_COLORS } from '../arena-theme';
import { hash, smoothstep } from '../canvas-math';
import { copyColor } from '../marks';
import type { EffectMoment } from './effect-moment';
import type { LookContext, WeaponLook } from './weapon-look';
import { WHITE } from './whites';

// The main colour is the one the menus show the weapon in.
const ICE: Rgb = WEAPON_COLORS['cryo-pulse'];
const ICE_LIGHT: Rgb = [226, 247, 255];

export const CRYO_PULSE_LOOK: WeaponLook = {
  burstColors: () => ({ core: ICE, light: ICE_LIGHT }),
  burstSparks: { look: 'sparkle', countFactor: 1 },
  acting: {
    tint: { mode: 'cryo', wholeColony: false },
    marks: iceMarks,
  },
  aftermath: null,
};

/**
 * Ice: a frozen sheet with facets and cracks, a bright rim with frost
 * crystals standing out of it, sparkles glittering over it.
 */
function iceMarks(effect: EffectMoment, ctx: LookContext): void {
  const { x, y, seed, fade, elapsedSec } = effect;
  const { unit, timeSec: t } = ctx;
  const grow = smoothstep(0, 0.35, elapsedSec);
  const radius = effect.radius * (0.3 + 0.7 * grow);

  const ice = ctx.over.add('field', x, y, effect.radius, ICE, 0.8 * fade);
  ice.weapon = 'cryo-pulse';
  copyColor(ice.color2, ICE_LIGHT);
  ice.timeSec = t;
  ice.growth = 0.3 + 0.7 * grow;

  const rim = ctx.light.add('ring', x, y, radius, ICE_LIGHT, 0.65 * fade);
  rim.size = 1.3 * unit;
  const inner = ctx.light.add(
    'ring',
    x,
    y,
    radius * 0.86,
    ICE_LIGHT,
    0.25 * fade
  );
  inner.size = 0.5 * unit;

  const crystals = ctx.particles.budget < 120 ? 10 : 16;
  for (let i = 0; i < crystals; i++) {
    const h = hash(i, seed, 7);
    const angle = ((i + h * 0.6) / crystals) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const length =
      effect.radius *
      (0.16 + 0.16 * h) *
      grow *
      (1 + 0.05 * Math.sin(t * 3 + i));
    const base = radius * 0.97;
    const outward = ctx.over.add(
      'ellipse',
      x + cos * (base + length * 0.4),
      y + sin * (base + length * 0.4),
      length * 0.5,
      ICE,
      0.9 * fade
    );
    outward.size = Math.max(0.45 * unit, length * 0.12);
    outward.angle = angle;
    copyColor(outward.color2, WHITE);
    const inward = ctx.over.add(
      'ellipse',
      x + cos * (base - length * 0.25),
      y + sin * (base - length * 0.25),
      length * 0.3,
      ICE_LIGHT,
      0.7 * fade
    );
    inward.size = Math.max(0.35 * unit, length * 0.08);
    inward.angle = angle;
    const tip = base + length * 0.9;
    ctx.light.add(
      'glow',
      x + cos * tip,
      y + sin * tip,
      1.8 * unit,
      ICE_LIGHT,
      0.6 * fade * (0.5 + 0.5 * Math.sin(t * 5 + i * 2.1))
    );
  }

  for (let n = ctx.particles.emitCount(45, ctx.deltaSec); n > 0; n--) {
    const [sx, sy] = ctx.particles.pointIn(x, y, radius);
    ctx.particles.spawn(
      'sparkle',
      sx,
      sy,
      0,
      0,
      0.35 + ctx.random() * 0.35,
      (0.8 + ctx.random() * 0.8) * unit,
      ICE_LIGHT
    );
  }
}
