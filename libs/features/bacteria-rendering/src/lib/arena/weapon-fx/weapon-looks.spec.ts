import {
  seeded,
  type WeaponFire,
  type WeaponId,
  WEAPONS,
  weaponOf,
} from '@wolsok/feat-shared-bacteria-engine';
import { WEAPON_COLORS } from '../arena-theme';
import { type Color, type MarkKind, MarkLayer } from '../marks';
import { blankMoment, type EffectMoment } from './effect-moment';
import { Particles } from './particles';
import type { LookContext } from './weapon-look';
import { WEAPON_LOOKS } from './weapon-looks';
import { WHITE_HOT } from './whites';

const OWNER: Color = [255, 140, 0];
const IDS = WEAPONS.map(({ id }) => id);

function context(): LookContext {
  const random = seeded(1);
  return {
    ground: new MarkLayer(),
    over: new MarkLayer(),
    light: new MarkLayer(),
    particles: new Particles(1, random),
    unit: 1,
    random,
    timeSec: 1,
    deltaSec: 0.1,
  };
}

function moment(changes: Partial<EffectMoment> = {}): EffectMoment {
  return {
    ...blankMoment(),
    x: 100,
    y: 60,
    radius: 20,
    seed: 7,
    fade: 1,
    elapsedSec: 2,
    ownerColor: OWNER,
    ...changes,
  };
}

/** What a weapon draws while it acts, seen without the rest of the frame. */
function acting(weapon: WeaponId, effect = moment()): LookContext {
  const ctx = context();
  WEAPON_LOOKS[weapon].acting?.marks(effect, ctx);
  return ctx;
}

function count({ ground, over, light }: LookContext, kind: MarkKind): number {
  return [ground, over, light].flatMap((layer) => layer.ofKind(kind)).length;
}

describe('WEAPON_LOOKS', () => {
  it.each(IDS)('shows %s while it acts, or after its fire', (weapon) => {
    const { acting: look, aftermath } = WEAPON_LOOKS[weapon];

    expect(look !== null).toBe(weaponOf(weapon).durationSec > 0);
    expect(aftermath !== null).toBe(look === null);
  });

  it.each(IDS.filter((id) => id !== 'phage-strike'))(
    'draws one pattern of its own for %s and throws particles',
    (weapon) => {
      const ctx = acting(weapon);

      const [field, ...others] = [ctx.ground, ctx.over].flatMap((layer) =>
        layer.ofKind('field')
      );
      expect(field.weapon).toBe(weapon);
      expect(others).toEqual([]);
      expect(ctx.particles.flying).toBeGreaterThan(0);
    }
  );

  it('bursts in the colour the menus show, the shield in its owner’s', () => {
    const core = (id: WeaponId) => WEAPON_LOOKS[id].burstColors(OWNER).core;

    expect(core('toxin-bomb')).toEqual(WEAPON_COLORS['toxin-bomb']);
    expect(core('cryo-pulse')).toEqual(WEAPON_COLORS['cryo-pulse']);
    expect(core('agar-bloom')).toEqual(WEAPON_COLORS['agar-bloom']);
    expect(core('biofilm-shield')).toEqual(OWNER);
    // The phages keep their colour for the light: the core is white-hot.
    expect(core('phage-strike')).toEqual(WHITE_HOT);
  });

  it('tints the whole colony with the shield only', () => {
    expect(
      IDS.filter((id) => WEAPON_LOOKS[id].acting?.tint.wholeColony)
    ).toEqual(['biofilm-shield']);
  });

  it('unfurls the petals of a bloom as it goes on', () => {
    const petal = (elapsedSec: number) =>
      acting('agar-bloom', moment({ elapsedSec })).ground.ofKind('ellipse')[0]
        .radius;

    expect(petal(0.2)).toBeLessThan(petal(1.1) / 2);
  });

  it('spares crystals of the ice on a small particle budget', () => {
    const crystals = (budget: number) => {
      const ctx = context();
      ctx.particles.budget = budget;
      WEAPON_LOOKS['cryo-pulse'].acting?.marks(moment(), ctx);
      return count(ctx, 'ellipse') / 2;
    };

    expect(crystals(90)).toBe(10);
    expect(crystals(200)).toBe(16);
  });

  it('flies the phages in from outside the circle of the strike', () => {
    const ctx = context();
    const fire: WeaponFire = {
      playerId: 1,
      weapon: 'phage-strike',
      x: 100,
      y: 60,
      radius: 20,
      isBot: false,
    };

    WEAPON_LOOKS['phage-strike'].aftermath?.start(fire, OWNER, ctx);
    ctx.particles.marks(ctx.light);

    const phages = ctx.light.ofKind('hex');
    expect(phages.length).toBeGreaterThan(5);
    for (const { x, y } of phages) {
      expect(Math.hypot(x - 100, y - 60)).toBeGreaterThanOrEqual(25);
    }
  });

  it('flashes as the phages strike, then runs a wave out and turns bacteria', () => {
    const strike = (age: number) => {
      const ctx = context();
      WEAPON_LOOKS['phage-strike'].aftermath?.marks(
        { x: 100, y: 60, radius: 20, ownerColor: OWNER, age },
        ctx
      );
      return ctx;
    };
    const early = strike(0.05);
    const late = strike(0.5);
    const [earlyWave] = early.light.ofKind('field');
    const [lateWave] = late.light.ofKind('field');

    expect(early.light.ofKind('glow')).toHaveLength(2);
    expect(early.particles.flying).toBe(0);
    expect(late.light.ofKind('glow')).toHaveLength(0);
    expect(late.particles.flying).toBeGreaterThan(0);
    expect(lateWave).toMatchObject({ weapon: 'phage-strike', color2: OWNER });
    expect(lateWave.growth).toBeGreaterThan(earlyWave.growth);
    expect(lateWave.alpha).toBeLessThan(earlyWave.alpha);
  });
});
