import {
  type ActiveEffect,
  clamp,
  seeded,
  type WeaponFire,
  weaponOf,
} from '@wolsok/feat-shared-bacteria-engine';
import { type Color, copyColor, MarkLayer } from '../marks';
import { type Burst, BURST_SEC, burstMarks, throwSparks } from './burst';
import { type ColonyTint, WHOLE_COLONY } from './colony-tint';
import { blankMoment, setMoment } from './effect-moment';
import { Particles } from './particles';
import type { ActingLook, Aftermath, LookContext, Trail } from './weapon-look';
import { WEAPON_LOOKS } from './weapon-looks';
import { WHITE } from './whites';

/**
 * The weapons in the arena: what each looks like as it is fired and while
 * it acts, worked out once per frame for both painters - which then only
 * turn the marks into draw calls, so the WebGL and the canvas arena look
 * alike. What one weapon looks like is its `WeaponLook`.
 *
 * Everything here is for the eye only. The particles fly on a random
 * number generator of their own and the clock of the frames, never on the
 * engine's seeded one, so the war plays the same with or without them.
 */

/** What a frame hands the effects - see `ArenaFrame`. */
export interface WeaponFrame {
  deltaTimeSec: number;
  timeSec: number;
  reducedMotion: boolean;
  weaponFires: readonly WeaponFire[];
  weaponEffects: readonly ActiveEffect[];
  /** Each seat's colony colour, RGBA. */
  seatColors: ReadonlyMap<number, readonly number[]>;
  particleBudget: number;
}

/** What a fired weapon left in view, with the look that draws it. */
interface AftermathTrail extends Trail {
  aftermath: Aftermath;
}

/** The longest frame the effects move on by, in seconds. */
const MAX_DELTA_SEC = 0.1;

/**
 * The weapons' effects as they are drawn, frame by frame: the bursts of
 * the weapons fired, the effects acting, the particles flying - sorted
 * into three layers and the tints of the colonies:
 *
 * - `ground`, between the floor and the colonies - the agar a bloom grows,
 * - `over`, over the colonies - the toxin cloud, the ice, the membrane,
 * - `light`, added over everything as light - flashes, shockwaves, sparks.
 */
export class WeaponFx {
  public readonly ground = new MarkLayer();
  public readonly over = new MarkLayer();
  public readonly light = new MarkLayer();
  /** How the effects acting now shade the colonies. */
  public readonly tints: ColonyTint[] = [];
  private readonly bursts: Burst[] = [];
  private readonly aftermaths: AftermathTrail[] = [];
  private readonly particles: Particles;
  /** The tints of earlier frames, taken again so a frame allocates none. */
  private readonly tintPool: ColonyTint[] = [];
  /** The effect being drawn, filled anew for each. */
  private readonly moment = blankMoment();
  private readonly context: LookContext;

  public constructor(
    /** Cells per base cell - sparks are as big on every grid. */
    unit: number,
    /** The effects' own randomness - never the engine's. */
    random: () => number = seeded(0x5eed)
  ) {
    this.particles = new Particles(unit, random);
    this.context = {
      ground: this.ground,
      over: this.over,
      light: this.light,
      particles: this.particles,
      unit,
      random,
      timeSec: 0,
      deltaSec: 0,
    };
  }

  /** The particles flying right now. */
  public get particleCount(): number {
    return this.particles.flying;
  }

  /** True while anything of a weapon is to be drawn. */
  public get visible(): boolean {
    return (
      this.ground.count + this.over.count + this.light.count > 0 ||
      this.tints.length > 0
    );
  }

  /** Moves everything on by a frame and lays out its marks. */
  public update(frame: WeaponFrame): void {
    const deltaSec = clamp(frame.deltaTimeSec, 0, MAX_DELTA_SEC);
    this.context.timeSec = frame.timeSec;
    this.context.deltaSec = deltaSec;
    this.particles.budget = frame.particleBudget;
    if (this.idle(frame)) {
      // Nothing of a weapon about - most frames of most matches.
      if (this.visible) {
        this.clearMarks();
      }
      return;
    }

    this.age(deltaSec);
    this.particles.advance(deltaSec);
    for (const fire of frame.weaponFires) {
      this.fire(fire, seatRgb(frame.seatColors, fire.playerId));
    }

    this.clearMarks();
    for (const effect of frame.weaponEffects) {
      const { acting } = WEAPON_LOOKS[effect.weapon];
      if (acting !== null) {
        this.effectMarks(
          effect,
          acting,
          frame.seatColors.get(effect.owner) ?? WHITE
        );
      }
    }
    for (const trail of this.aftermaths) {
      trail.aftermath.marks(trail, this.context);
    }
    for (const burst of this.bursts) {
      burstMarks(burst, this.context);
    }
    this.particles.marks(this.light);
  }

  /** Lets go of everything - another match starts. */
  public reset(): void {
    this.bursts.length = 0;
    this.aftermaths.length = 0;
    this.particles.reset();
    this.clearMarks();
  }

  private idle(frame: WeaponFrame): boolean {
    return (
      this.particles.flying === 0 &&
      this.bursts.length === 0 &&
      this.aftermaths.length === 0 &&
      frame.weaponFires.length === 0 &&
      frame.weaponEffects.length === 0
    );
  }

  private clearMarks(): void {
    this.ground.clear();
    this.over.clear();
    this.light.clear();
    this.tints.length = 0;
  }

  private age(deltaSec: number): void {
    for (const burst of this.bursts) {
      burst.age += deltaSec;
    }
    for (const trail of this.aftermaths) {
      trail.age += deltaSec;
    }
    removeWhere(this.bursts, burstOver);
    removeWhere(this.aftermaths, aftermathOver);
  }

  /** A weapon fired: its burst, the sparks it throws, what it leaves. */
  private fire(fire: WeaponFire, ownerColor: Color): void {
    const look = WEAPON_LOOKS[fire.weapon];
    const { aftermath } = look;
    const { x, y, radius, isBot } = fire;
    this.bursts.push({ look, x, y, radius, ownerColor, isBot, age: 0 });
    throwSparks(fire, look, ownerColor, this.context);
    if (aftermath !== null) {
      this.aftermaths.push({ aftermath, x, y, radius, ownerColor, age: 0 });
      aftermath.start(fire, ownerColor, this.context);
    }
  }

  /** An effect acting now: its look, its particles and its tint. */
  private effectMarks(
    effect: ActiveEffect,
    acting: ActingLook,
    ownerRgba: readonly number[]
  ): void {
    setMoment(this.moment, effect, ownerRgba);
    if (this.moment.fade <= 0) {
      return;
    }
    acting.marks(this.moment, this.context);
    const tint = this.nextTint();
    tint.mode = acting.tint.mode;
    tint.x = effect.x;
    tint.y = effect.y;
    tint.radius = acting.tint.wholeColony ? WHOLE_COLONY : effect.radius;
    tint.strength = this.moment.fade;
    tint.ownerColor = ownerRgba;
    tint.enemies = weaponOf(effect.weapon).hostile;
  }

  /** Another tint of this frame, from the pool. */
  private nextTint(): ColonyTint {
    let tint = this.tintPool[this.tints.length];
    if (tint === undefined) {
      tint = { ...BLANK_TINT };
      this.tintPool.push(tint);
    }
    this.tints.push(tint);
    return tint;
  }
}

const BLANK_TINT: ColonyTint = {
  mode: 'toxin',
  x: 0,
  y: 0,
  radius: 0,
  strength: 0,
  ownerColor: WHITE,
  enemies: true,
};

/** A seat's colony colour as RGB - white for a seat without one. */
function seatRgb(
  seatColors: ReadonlyMap<number, readonly number[]>,
  seat: number
): Color {
  const rgb: Color = [0, 0, 0];
  copyColor(rgb, seatColors.get(seat) ?? WHITE);
  return rgb;
}

function burstOver(burst: Burst): boolean {
  return burst.age >= BURST_SEC;
}

function aftermathOver(trail: AftermathTrail): boolean {
  return trail.age >= trail.aftermath.durationSec;
}

function removeWhere<T>(items: T[], gone: (item: T) => boolean): void {
  let kept = 0;
  for (const item of items) {
    if (!gone(item)) {
      items[kept++] = item;
    }
  }
  items.length = kept;
}
