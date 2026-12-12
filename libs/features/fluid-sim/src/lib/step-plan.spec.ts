import { DEFAULT_FLUID_CONFIG } from './config';
import { planStep, VISCOSITY_ITERATIONS, viscosityWeight } from './step-plan';

describe('planStep', () => {
  it('runs every pass in order with vorticity and viscosity on', () => {
    const plan = planStep({
      ...DEFAULT_FLUID_CONFIG,
      vorticity: 10,
      viscosity: 0.5,
      pressureIterations: 25,
    });
    expect(plan).toEqual([
      { pass: 'curl', iterations: 1 },
      { pass: 'vorticity', iterations: 1 },
      { pass: 'diffuse', iterations: VISCOSITY_ITERATIONS },
      { pass: 'divergence', iterations: 1 },
      { pass: 'pressure-decay', iterations: 1 },
      { pass: 'pressure', iterations: 25 },
      { pass: 'gradient-subtract', iterations: 1 },
      { pass: 'advect-velocity', iterations: 1 },
      { pass: 'advect-dye', iterations: 1 },
    ]);
  });

  it('leaves out the passes a setting switched off', () => {
    const passes = planStep({
      ...DEFAULT_FLUID_CONFIG,
      vorticity: 0,
      viscosity: 0,
    }).map((planned) => planned.pass);
    expect(passes).not.toContain('curl');
    expect(passes).not.toContain('vorticity');
    expect(passes).not.toContain('diffuse');
    expect(passes[0]).toBe('divergence');
  });

  it('weighs the viscosity by time', () => {
    expect(viscosityWeight(0, 1 / 60)).toBe(0);
    expect(viscosityWeight(1, 1 / 30)).toBeCloseTo(
      2 * viscosityWeight(1, 1 / 60)
    );
  });
});
