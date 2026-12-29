import { type Rgb, WEAPON_COLORS } from '../arena-theme';
import { mix, smoothstep } from '../canvas-math';
import { copyColor } from '../marks';
import type { EffectMoment } from './effect-moment';
import type { LookContext, WeaponLook } from './weapon-look';

/** The colour the menus show the weapon in. */
const MEMBRANE: Rgb = WEAPON_COLORS['biofilm-shield'];

export const BIOFILM_SHIELD_LOOK: WeaponLook = {
  burstColors: (ownerColor) => ({
    core: ownerColor,
    light: membraneLight(ownerColor),
  }),
  burstSparks: { look: 'spark', countFactor: 1 },
  acting: {
    tint: { mode: 'shield', wholeColony: true },
    marks: membraneMarks,
  },
  aftermath: null,
};

/** The owner's colour with the membrane's shine. */
function membraneLight(ownerColor: Rgb): Rgb {
  return mix(ownerColor, MEMBRANE, 0.55);
}

/**
 * A pulsing membrane of hexagons in the owner's colour, rimmed with light,
 * a few cells of it drifting round the rim and glints running along it.
 * The owner's whole colony wears the membrane too - see its tint.
 */
function membraneMarks(effect: EffectMoment, ctx: LookContext): void {
  const { x, y, radius, fade, elapsedSec, ownerColor } = effect;
  const { unit, timeSec: t } = ctx;
  const light = membraneLight(ownerColor);
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);

  ctx.ground.add('glow', x, y, radius * 1.15, ownerColor, 0.18 * fade);
  const membrane = ctx.over.add('field', x, y, radius, ownerColor, 0.75 * fade);
  membrane.weapon = 'biofilm-shield';
  copyColor(membrane.color2, light);
  membrane.timeSec = t;
  membrane.growth = smoothstep(0, 0.35, elapsedSec);

  const rim = ctx.light.add(
    'ring',
    x,
    y,
    radius,
    light,
    (0.45 + 0.35 * pulse) * fade
  );
  rim.size = 1.4 * unit;
  const halo = ctx.light.add('ring', x, y, radius * 1.06, light, 0.25 * fade);
  halo.size = 0.6 * unit;

  for (let i = 0; i < 6; i++) {
    const angle = t * 0.5 + (i / 6) * Math.PI * 2;
    const cell = ctx.over.add(
      'hex',
      x + Math.cos(angle) * radius * 0.98,
      y + Math.sin(angle) * radius * 0.98,
      2.2 * unit,
      light,
      0.65 * fade
    );
    cell.size = 0.4 * unit;
    cell.angle = angle;
  }

  for (let n = ctx.particles.emitCount(16, ctx.deltaSec); n > 0; n--) {
    const angle = ctx.random() * Math.PI * 2;
    const way = ctx.random() < 0.5 ? 1 : -1;
    const speed = 18 * unit * way;
    ctx.particles.spawn(
      'glint',
      x + Math.cos(angle) * radius,
      y + Math.sin(angle) * radius,
      -Math.sin(angle) * speed,
      Math.cos(angle) * speed,
      0.5 + ctx.random() * 0.3,
      (0.8 + ctx.random() * 0.6) * unit,
      light
    );
  }
}
