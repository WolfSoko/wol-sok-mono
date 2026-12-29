import { clamp, type WeaponFire } from '@wolsok/feat-shared-bacteria-engine';
import { type Rgb, WEAPON_COLORS } from '../arena-theme';
import { mix } from '../canvas-math';
import { copyColor } from '../marks';
import { easeOut } from './easing';
import type { LookContext, Trail, WeaponLook } from './weapon-look';
import { WHITE, WHITE_HOT } from './whites';

/** The colour the menus show the weapon in. */
const PHAGE: Rgb = WEAPON_COLORS['phage-strike'];
const PHAGE_LIGHT: Rgb = mix(PHAGE, WHITE, 0.3);
const PHAGE_BURST: Rgb = mix(PHAGE, WHITE, 0.35);

/** Seconds a phage strike stays in view, though it acts for one frame. */
export const STRIKE_SEC = 1.2;

/**
 * Drawn from its fire alone: the engine hands the one frame it acts in
 * over together with it.
 */
export const PHAGE_STRIKE_LOOK: WeaponLook = {
  burstColors: () => ({ core: WHITE_HOT, light: PHAGE_BURST }),
  burstSparks: { look: 'spark', countFactor: 1.4 },
  acting: null,
  aftermath: {
    durationSec: STRIKE_SEC,
    start: throwPhages,
    marks: strikeMarks,
  },
};

/** The phages fly in from around the strike. */
function throwPhages(
  { x, y, radius }: WeaponFire,
  ownerColor: Rgb,
  { particles, random, unit }: LookContext
): void {
  // The phages in the weapon's colour; the bacteria they turn spark in
  // the striker's.
  const turned = turnedColor(ownerColor);
  const count = Math.round(clamp(particles.budget * 0.12, 8, 32));
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const from = radius * (1.25 + random() * 0.5);
    const toAngle = random() * Math.PI * 2;
    const to = Math.sqrt(random()) * radius * 0.75;
    const particle = particles.spawn(
      'phage',
      x + Math.cos(angle) * from,
      y + Math.sin(angle) * from,
      0,
      0,
      0.28 + random() * 0.14,
      (1.1 + random() * 0.8) * unit,
      PHAGE_LIGHT
    );
    if (particle != null) {
      particle.fromX = particle.x;
      particle.fromY = particle.y;
      particle.toX = x + Math.cos(toAngle) * to;
      particle.toY = y + Math.sin(toAngle) * to;
      particle.spin = (random() - 0.5) * 12;
      copyColor(particle.convert, turned);
    }
  }
}

/**
 * A white-hot flash, a wave of hexagons running out over the circle in the
 * striker's colour, and sparks where bacteria turn.
 */
function strikeMarks(trail: Trail, ctx: LookContext): void {
  const { x, y, radius, age, ownerColor } = trail;
  const t = age / STRIKE_SEC;
  const { unit } = ctx;
  if (age < 0.2) {
    const flash = 1 - age / 0.2;
    ctx.light.add('glow', x, y, radius * 1.7, WHITE_HOT, flash * flash);
    ctx.light.add('glow', x, y, radius * 0.6, WHITE, flash);
  }
  const wave = ctx.light.add(
    'field',
    x,
    y,
    radius * 1.15,
    WHITE_HOT,
    Math.pow(1 - t, 1.2)
  );
  wave.weapon = 'phage-strike';
  copyColor(wave.color2, ownerColor);
  wave.timeSec = ctx.timeSec;
  wave.growth = easeOut(t);

  const rim = ctx.light.add(
    'ring',
    x,
    y,
    radius,
    mix(ownerColor, WHITE, 0.4),
    0.5 * (1 - t) * (0.6 + 0.4 * Math.sin(age * 25))
  );
  rim.size = unit;

  if (age > 0.25 && age < 0.9) {
    const sparkColor = turnedColor(ownerColor);
    for (let n = ctx.particles.emitCount(90, ctx.deltaSec); n > 0; n--) {
      const [sx, sy] = ctx.particles.pointIn(x, y, radius * 0.85);
      ctx.particles.convertSparks(sx, sy, sparkColor, 1);
    }
  }
}

/** What a bacterium sparks in as it turns to the striker. */
function turnedColor(ownerColor: Rgb): Rgb {
  return mix(ownerColor, WHITE, 0.3);
}
