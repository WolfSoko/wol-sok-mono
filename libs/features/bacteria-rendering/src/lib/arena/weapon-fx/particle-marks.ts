import { type Color, copyColor, type MarkLayer } from '../marks';
import { bell } from './easing';
import { WHITE } from './whites';

/** How a particle looks and moves. */
export type ParticleLook =
  | 'spark'
  | 'spore'
  | 'sparkle'
  | 'mote'
  | 'phage'
  | 'glint';

export interface Particle {
  alive: boolean;
  look: ParticleLook;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Per second, how much of its speed it loses. */
  drag: number;
  /** Cells per second squared - motes rise, spores sink a little. */
  ay: number;
  age: number;
  life: number;
  size: number;
  angle: number;
  spin: number;
  /** Where in its sway or twinkle it starts, radians. */
  phase: number;
  /** A phage's start and the bacterium it homes in on. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: Color;
  /** A phage's: the colour the bacterium it reaches turns to. */
  convert: Color;
}

/** The two rays of a sparkle's star. */
const RAY_TURNS: readonly number[] = [0, Math.PI / 2];

/** Draws a particle as its look says. */
export function particleMarks(
  particle: Particle,
  light: MarkLayer,
  unit: number
): void {
  const t = particle.age / particle.life;
  const { x, y, size, color } = particle;
  switch (particle.look) {
    case 'spark': {
      // A streak along its flight, longer the faster it flies.
      const speed = Math.hypot(particle.vx, particle.vy);
      const streak = light.add(
        'ellipse',
        x,
        y,
        size + speed * 0.025,
        color,
        1 - t
      );
      streak.size = size * 0.45;
      streak.angle = Math.atan2(particle.vy, particle.vx);
      copyColor(streak.color2, WHITE);
      break;
    }
    case 'spore':
      light.add('glow', x, y, size * 1.8, color, 0.55 * bell(t));
      break;
    case 'sparkle': {
      // A four-pointed star, twinkling once.
      const twinkle = Math.sin(Math.PI * t);
      for (const turn of RAY_TURNS) {
        const ray = light.add(
          'ellipse',
          x,
          y,
          size * 1.6 * twinkle,
          color,
          twinkle
        );
        ray.size = size * 0.18;
        ray.angle = particle.angle + turn;
      }
      break;
    }
    case 'mote':
      light.add(
        'glow',
        x + Math.sin(particle.age * 3 + particle.phase) * 1.2 * unit,
        y,
        size * 1.5,
        color,
        0.8 * bell(t)
      );
      break;
    case 'phage': {
      const cell = light.add(
        'hex',
        x,
        y,
        size,
        color,
        Math.min(1, particle.age / 0.08)
      );
      cell.size = 0.35 * unit;
      cell.angle = particle.angle;
      light.add('glow', x, y, size * 2.2, color, 0.3);
      break;
    }
    case 'glint':
      light.add('glow', x, y, size * 1.6, color, 0.8 * bell(t));
      break;
  }
}
