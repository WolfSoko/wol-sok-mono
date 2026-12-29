import { clamp, type WeaponFire } from '@wolsok/feat-shared-bacteria-engine';
import type { Rgb } from '../arena-theme';
import { easeOut } from './easing';
import type { LookContext, Trail, WeaponLook } from './weapon-look';
import { WHITE } from './whites';

/** Seconds the burst of a weapon being fired lasts. */
export const BURST_SEC = 0.7;

const SHADOW: Rgb = [0, 0, 0];

/** A weapon going off: the shockwave and the flash at the crosshair. */
export interface Burst extends Trail {
  look: WeaponLook;
  isBot: boolean;
}

/** The sparks a weapon throws as it goes off. */
export function throwSparks(
  fire: WeaponFire,
  look: WeaponLook,
  ownerColor: Rgb,
  { particles, random, unit }: LookContext
): void {
  const { core, light } = look.burstColors(ownerColor);
  const { look: sparkLook, countFactor } = look.burstSparks;
  const count = Math.round(
    clamp(particles.budget * 0.14, 6, 40) * countFactor * (fire.isBot ? 0.7 : 1)
  );
  const reach = Math.sqrt(Math.max(4, fire.radius) / 18);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const speed =
      (sparkLook === 'spark' ? 45 + random() * 95 : 25 + random() * 50) *
      unit *
      reach;
    const particle = particles.spawn(
      // Every other one a spark: a burst always crackles.
      i % 2 === 0 ? 'spark' : sparkLook,
      fire.x,
      fire.y,
      Math.cos(angle) * speed,
      Math.sin(angle) * speed,
      0.35 + random() * 0.45,
      (0.6 + random() * 0.8) * unit,
      random() < 0.5 ? core : light
    );
    if (particle != null) {
      particle.drag = 3.2;
    }
  }
}

/**
 * A weapon going off: a flash at the crosshair with a white-hot core,
 * a shockwave running out past the circle with a shadow inside it, and
 * a second ring trailing it.
 */
export function burstMarks(burst: Burst, ctx: LookContext): void {
  const { x, y, radius, age, look } = burst;
  const { unit } = ctx;
  const t = age / BURST_SEC;
  const out = easeOut(t);
  const left = 1 - t;
  const strength = burst.isBot ? 0.75 : 1;
  const { core, light } = look.burstColors(burst.ownerColor);

  ctx.light.add(
    'glow',
    x,
    y,
    radius * (0.3 + 0.45 * out),
    light,
    Math.pow(left, 2.5) * strength
  );
  if (age < 0.14) {
    ctx.light.add('glow', x, y, radius * 0.22, WHITE, 1 - age / 0.14);
  }
  const shadow = ctx.over.add(
    'ring',
    x,
    y,
    Math.max(0, radius * 1.25 * out - 1.5 * unit),
    SHADOW,
    0.28 * left * strength
  );
  shadow.size = 2 * unit * left + 0.3 * unit;
  const shock = ctx.light.add(
    'ring',
    x,
    y,
    radius * 1.25 * out,
    core,
    0.85 * Math.pow(left, 1.4) * strength
  );
  shock.size = Math.max(0.6 * unit, 3 * unit * left);
  if (age > 0.07) {
    const t2 = (age - 0.07) / (BURST_SEC - 0.07);
    const trail = ctx.light.add(
      'ring',
      x,
      y,
      radius * 0.95 * easeOut(t2),
      light,
      0.6 * (1 - t2) * (1 - t2) * strength
    );
    trail.size = 1.2 * unit * (1 - t2) + 0.3 * unit;
  }
}
