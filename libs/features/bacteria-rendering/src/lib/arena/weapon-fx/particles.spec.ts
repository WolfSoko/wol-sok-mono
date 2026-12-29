import { seeded } from '@wolsok/feat-shared-bacteria-engine';
import { MarkLayer } from '../marks';
import type { Particle, ParticleLook } from './particle-marks';
import { MAX_PARTICLES, Particles } from './particles';

const RED = [200, 20, 20] as const;
const BLUE = [40, 120, 255] as const;

function spawn(
  particles: Particles,
  look: ParticleLook = 'spark',
  life = 1
): Particle | null {
  return particles.spawn(look, 10, 20, 6, 0, life, 2, [...RED]);
}

describe('Particles', () => {
  it('flies no more than the budget, and the budget no more than the pool', () => {
    const particles = new Particles(1, seeded(1));
    particles.budget = 2;

    expect([1, 2, 3].map(() => spawn(particles) !== null)).toEqual([
      true,
      true,
      false,
    ]);
    expect(particles.flying).toBe(2);

    particles.budget = 10_000;
    expect(particles.budget).toBe(MAX_PARTICLES);
  });

  it('takes a spent particle again before the pool grows', () => {
    const particles = new Particles(1, seeded(1));
    const first = spawn(particles, 'spark', 0.1);
    particles.advance(0.2);

    expect(particles.flying).toBe(0);
    expect(spawn(particles)).toBe(first);
    expect(particles).toHaveLength(1);
  });

  it('keeps the pool on a reset and lets go of what flies', () => {
    const particles = new Particles(1, seeded(1));
    spawn(particles);

    particles.reset();

    expect(particles.flying).toBe(0);
    expect(particles).toHaveLength(1);
  });

  it('moves a particle along, slowed by its drag', () => {
    const particles = new Particles(1, seeded(1));
    const free = spawn(particles);
    const dragged = spawn(particles);
    if (dragged !== null) {
      dragged.drag = 3;
    }

    particles.advance(0.5);

    expect(free?.x).toBeCloseTo(13);
    expect(dragged?.x).toBeGreaterThan(10);
    expect(dragged?.x).toBeLessThan(11);
  });

  it('turns a phage that arrives into sparks in the colour of its striker', () => {
    const particles = new Particles(1, seeded(1));
    const phage = spawn(particles, 'phage', 0.1);
    Object.assign(phage ?? {}, { toX: 50, toY: 60, convert: [...BLUE] });

    particles.advance(0.2);
    const light = new MarkLayer();
    particles.marks(light);

    expect(particles.flying).toBe(3);
    expect(light.ofKind('hex')).toHaveLength(0);
    const sparks = light.ofKind('ellipse');
    expect(sparks).toHaveLength(3);
    for (const spark of sparks) {
      expect(spark.color).toEqual(BLUE);
      // Those thrown into slots behind the phage's have moved already.
      expect(Math.hypot(spark.x - 50, spark.y - 60)).toBeLessThan(8);
    }
  });

  it('emits in step with the budget, the rest of a particle by chance', () => {
    const always = new Particles(1, () => 0);
    const never = new Particles(1, () => 0.999);
    always.budget = never.budget = 100;

    // 100 a second at the reference budget of 200: 2.5 in 0.05 s at half.
    expect(always.emitCount(100, 0.05)).toBe(3);
    expect(never.emitCount(100, 0.05)).toBe(2);
  });

  it('finds random points only in the circle', () => {
    const particles = new Particles(1, seeded(1));

    for (let i = 0; i < 50; i++) {
      const [x, y] = particles.pointIn(5, 5, 3);
      expect(Math.hypot(x - 5, y - 5)).toBeLessThanOrEqual(3);
    }
  });
});
