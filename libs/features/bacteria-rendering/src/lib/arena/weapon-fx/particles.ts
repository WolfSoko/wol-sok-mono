import {
  clamp,
  type ScreenResolution,
  seeded,
} from '@wolsok/feat-shared-bacteria-engine';
import type { Rgb } from '../arena-theme';
import { lerp } from '../canvas-math';
import { copyColor, type MarkLayer } from '../marks';
import { easeIn } from './easing';
import {
  type Particle,
  type ParticleLook,
  particleMarks,
} from './particle-marks';

/** The share of the particles a player who asked for less motion gets. */
const REDUCED_MOTION_SHARE = 0.35;

/**
 * How many particles the weapons may fly at once: as many as the canvas
 * has pixels for, and fewer for players who asked for less motion.
 */
export function particleBudget(
  screen: ScreenResolution,
  reducedMotion: boolean
): number {
  const budget = PARTICLE_BUDGETS[screen] ?? PARTICLE_BUDGETS.medium;
  return reducedMotion ? Math.round(budget * REDUCED_MOTION_SHARE) : budget;
}

const PARTICLE_BUDGETS: Record<ScreenResolution, number> = {
  low: 90,
  medium: 170,
  high: 260,
  'full-hd': 320,
};

/** The most particles there ever are - the pool is this big. */
export const MAX_PARTICLES = 320;

/** The budget the emission rates below are written for. */
const REFERENCE_BUDGET = 200;

/**
 * The particles the weapons throw, from a pool: emitted within the budget,
 * moved on every frame and drawn into the light.
 */
export class Particles {
  private readonly pool: Particle[] = [];
  /** Where the search for a free particle starts. */
  private nextParticle = 0;
  private aliveCount = 0;
  private currentBudget = REFERENCE_BUDGET;

  public constructor(
    /** Cells per base cell - sparks are as big on every grid. */
    private readonly unit: number,
    /** The effects' own randomness - never the engine's. */
    private readonly random: () => number = seeded(0x5eed)
  ) {}

  /** The particles flying right now. */
  public get flying(): number {
    return this.aliveCount;
  }

  /** The particles the pool holds, flying or spent. */
  public get length(): number {
    return this.pool.length;
  }

  /** How many may fly at once. */
  public get budget(): number {
    return this.currentBudget;
  }

  public set budget(budget: number) {
    this.currentBudget = clamp(budget, 0, MAX_PARTICLES);
  }

  /** Lets go of every particle; the pool stays. */
  public reset(): void {
    for (const particle of this.pool) {
      particle.alive = false;
    }
    this.aliveCount = 0;
  }

  /** Lays out the marks of every particle flying. */
  public marks(light: MarkLayer): void {
    for (const particle of this.pool) {
      if (particle.alive) {
        particleMarks(particle, light, this.unit);
      }
    }
  }

  /** A particle from the pool - null once the budget is spent. */
  public spawn(
    look: ParticleLook,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: Rgb
  ): Particle | null {
    if (this.aliveCount >= this.currentBudget) {
      return null;
    }
    // A dead particle is taken again before the pool grows, so it stays as
    // big as the most that flew at once and every frame walks only those.
    let particle: Particle | undefined;
    if (this.aliveCount < this.pool.length) {
      for (let tried = 0; tried < this.pool.length; tried++) {
        const candidate = this.pool[this.nextParticle];
        this.nextParticle = (this.nextParticle + 1) % this.pool.length;
        if (!candidate.alive) {
          particle = candidate;
          break;
        }
      }
    } else if (this.pool.length < MAX_PARTICLES) {
      particle = blankParticle();
      this.pool.push(particle);
    }
    if (particle === undefined) {
      return null;
    }
    this.aliveCount++;
    particle.alive = true;
    particle.look = look;
    particle.x = x;
    particle.y = y;
    particle.vx = vx;
    particle.vy = vy;
    particle.drag = 0;
    particle.ay = 0;
    particle.age = 0;
    particle.life = life;
    particle.size = size;
    particle.angle = this.random() * Math.PI;
    particle.spin = 0;
    particle.phase = this.random() * Math.PI * 2;
    copyColor(particle.color, color);
    return particle;
  }

  /** Moves every particle on; a phage that arrives turns into sparks. */
  public advance(deltaSec: number): void {
    for (const particle of this.pool) {
      if (!particle.alive) {
        continue;
      }
      particle.age += deltaSec;
      if (particle.age >= particle.life) {
        particle.alive = false;
        this.aliveCount--;
        if (particle.look === 'phage') {
          // It has reached its bacterium, which turns: sparks fly in the
          // striker's colour.
          this.convertSparks(particle.toX, particle.toY, particle.convert, 3);
        }
        continue;
      }
      if (particle.look === 'phage') {
        const k = easeIn(particle.age / particle.life);
        particle.x = lerp(particle.fromX, particle.toX, k);
        particle.y = lerp(particle.fromY, particle.toY, k);
      } else {
        const keep = Math.exp(-particle.drag * deltaSec);
        particle.vx *= keep;
        particle.vy = particle.vy * keep + particle.ay * deltaSec;
        particle.x += particle.vx * deltaSec;
        particle.y += particle.vy * deltaSec;
      }
      particle.angle += particle.spin * deltaSec;
    }
  }

  /** Sparks where bacteria turn to the striking colony. */
  public convertSparks(x: number, y: number, color: Rgb, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const speed = (12 + this.random() * 22) * this.unit;
      const particle = this.spawn(
        'spark',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.25 + this.random() * 0.25,
        (0.5 + this.random() * 0.5) * this.unit,
        color
      );
      if (particle != null) {
        particle.drag = 4;
      }
    }
  }

  /** How many particles to emit this frame, at so many a second. */
  public emitCount(perSec: number, deltaSec: number): number {
    const expected =
      (perSec * deltaSec * this.currentBudget) / REFERENCE_BUDGET;
    const whole = Math.floor(expected);
    return whole + (this.random() < expected - whole ? 1 : 0);
  }

  /** A random point in a circle. */
  public pointIn(x: number, y: number, radius: number): [number, number] {
    const angle = this.random() * Math.PI * 2;
    const distance = Math.sqrt(this.random()) * radius;
    return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance];
  }
}

function blankParticle(): Particle {
  return {
    alive: false,
    look: 'spark',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    drag: 0,
    ay: 0,
    age: 0,
    life: 1,
    size: 1,
    angle: 0,
    spin: 0,
    phase: 0,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    color: [0, 0, 0],
    convert: [0, 0, 0],
  };
}
