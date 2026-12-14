import { gameBalance } from '@wolsok/feat-shared-bacteria-engine';
import {
  createIntEffectUniforms,
  DETERMINISTIC_REPORT_LAG,
  frameSeed,
  GridFrame,
  intMatchUniforms,
} from '@wolsok/feat-shared-bacteria-engine/gpu';
import { Program } from './gl-utils';
import { GpuFloatRules, GpuIntRules, Programs } from './gpu-rules';

/** A uniform handed over: which pass, which uniform, which setter. */
interface Handed {
  pass: string;
  uniform: string;
  setter: string;
  value: unknown;
}

/**
 * A context that notes every uniform handed to it by pass and name - each
 * location stands for its name, each program for its pass.
 */
function recordingGl() {
  const handed: Handed[] = [];
  let pass = '';
  const gl = new Proxy(
    {},
    {
      get: (_target, name: string) =>
        name === 'useProgram'
          ? (program: string) => {
              pass = program;
            }
          : (uniform: string, value: unknown) => {
              handed.push({ pass, uniform, setter: name, value });
            },
    }
  ) as WebGL2RenderingContext;
  /** What a pass got for a uniform. */
  const value = (passName: string, uniform: string) =>
    handed.find((h) => h.pass === passName && h.uniform === uniform);
  return { gl, handed, value };
}

/** Programs whose program is their pass's name and each location its uniform's. */
function namedPrograms(): Programs {
  const uniforms = new Proxy({}, { get: (_target, name) => name });
  const program = (name: string): Program => ({
    program: name as unknown as WebGLProgram,
    uniforms: uniforms as Program['uniforms'],
  });
  return {
    influence: program('influence'),
    hunt: program('hunt'),
    intent: program('intent'),
    apply: program('apply'),
    crush: program('crush'),
    combat: program('combat'),
    feed: program('feed'),
    report: program('report'),
    effects: program('effects'),
  };
}

/** The passes that got a uniform, each once, in the order they got theirs. */
function passesHanded(handed: readonly Handed[]): string[] {
  return [...new Set(handed.map(({ pass }) => pass))];
}

/** The match uniforms a pass got, by name: floats, ints and uints together. */
function matchUniforms(
  set: jest.Mock,
  pass: string
): Record<string, number> | undefined {
  const call = set.mock.calls.find(([program]) => program.program === pass);
  return call && { ...call[1], ...call[2], ...call[3] };
}

function frame(): GridFrame {
  return {
    deltaTimeSec: 1 / 30,
    uniforms: {
      steps: Int32Array.of(2, 1, 0, 0),
      targets: Float32Array.of(10, 12, 40, 8, NaN, NaN, NaN, NaN),
      aggression: Float32Array.of(0.5, 0.25, 0, 0),
      attack: Float32Array.of(1, 1.5, 0, 0),
      divideChance: Float32Array.of(0.1, 0.2, 0, 0),
      divideBudget: Float32Array.of(3, 4, 0, 0),
      pellets: Float32Array.of(20, 20, 1),
      toughness: Float32Array.of(1, 2, 0, 0),
      effects: new Float32Array(4),
      effectKinds: new Int32Array(2),
    },
    intEffects: createIntEffectUniforms(),
    pelletCount: 1,
    effectCount: 1,
  };
}

describe('GpuIntRules', () => {
  const rules = new GpuIntRules(gameBalance, 1234);

  it('takes every report a fixed lag late, and seeds the draws of each step from the match’s seed', () => {
    expect(rules.reportLag).toBe(DETERMINISTIC_REPORT_LAG);
    expect(rules.seed(7)).toBe(frameSeed(1234, 7));
    expect(rules.seed(8)).not.toBe(rules.seed(7));
  });

  it('hands the intent and combat passes the frame in integers', () => {
    const { gl, handed, value } = recordingGl();
    const f = frame();
    rules.uploadFrame(gl, namedPrograms(), f);
    expect(value('intent', 'uSteps[0]')).toMatchObject({
      setter: 'uniform1iv',
      value: f.uniforms.steps,
    });
    expect(value('intent', 'uTarget[0]')?.setter).toBe('uniform2iv');
    expect(value('intent', 'uAggression[0]')?.setter).toBe('uniform1iv');
    expect(value('intent', 'uDivideChance[0]')?.setter).toBe('uniform1uiv');
    // The integer passes work the budget out from the tick themselves.
    expect(value('intent', 'uDivideBudget[0]')).toBeUndefined();
    // The apply pass reads the intents, not the frame.
    expect(passesHanded(handed)).toEqual(['intent', 'combat']);
    expect(value('combat', 'uPellets[0]')?.setter).toBe('uniform3iv');
    expect(value('combat', 'uPelletCount')?.value).toBe(1);
    expect(value('combat', 'uAttack[0]')?.setter).toBe('uniform1iv');
    expect(value('combat', 'uDrain[0]')?.setter).toBe('uniform1iv');
    expect(value('combat', 'uDt')).toBeUndefined();
  });

  it('sets what a bacterium decides by into the intent pass, and the parent’s share into the apply pass', () => {
    const set = jest.fn();
    rules.setMatchUniforms(namedPrograms(), set);
    const ints = intMatchUniforms(gameBalance);
    expect(matchUniforms(set, 'intent')).toEqual({
      uJitter: ints.jitter,
      uDivideThreshold: ints.divideThreshold,
    });
    expect(matchUniforms(set, 'apply')).toEqual({
      uParentShare: ints.parentShare,
    });
  });

  it('hands the passes the integer circles of the effects', () => {
    const { gl, handed } = recordingGl();
    const f = frame();
    rules.uploadEffects(gl, namedPrograms().intent.uniforms, f);
    expect(handed.map(({ uniform, value }) => [uniform, value])).toEqual([
      ['uEffects[0]', f.intEffects.circles],
      ['uEffectKinds[0]', f.intEffects.kinds],
    ]);
  });
});

describe('GpuFloatRules', () => {
  const rules = new GpuFloatRules(gameBalance);

  it('takes the reports as the GPU finishes them, and seeds the draws of each step from the step alone', () => {
    expect(rules.reportLag).toBeNull();
    expect(rules.seed(7)).toBe((7 * 2654435761) >>> 0);
  });

  it('hands the intent and combat passes the frame as it is', () => {
    const { gl, handed, value } = recordingGl();
    const f = frame();
    rules.uploadFrame(gl, namedPrograms(), f);
    const u = f.uniforms;
    expect(value('intent', 'uSteps[0]')?.value).toBe(u.steps);
    expect(value('intent', 'uTarget[0]')?.value).toBe(u.targets);
    expect(value('intent', 'uAggression[0]')?.value).toBe(u.aggression);
    expect(value('intent', 'uDivideChance[0]')?.value).toBe(u.divideChance);
    expect(value('intent', 'uDivideBudget[0]')?.value).toBe(u.divideBudget);
    expect(passesHanded(handed)).toEqual(['intent', 'combat']);
    expect(value('combat', 'uPellets[0]')?.value).toBe(u.pellets);
    expect(value('combat', 'uPelletCount')?.value).toBe(1);
    expect(value('combat', 'uDt')?.value).toBe(f.deltaTimeSec);
    expect(value('combat', 'uAttack[0]')?.value).toBe(u.attack);
    expect(value('combat', 'uToughness[0]')?.value).toBe(u.toughness);
    expect(value('combat', 'uNutrientGain')?.value).toBeCloseTo(
      gameBalance.nutrientDrainPerSec * f.deltaTimeSec
    );
  });

  it('hands the passes the float circles of the effects', () => {
    const { gl, handed } = recordingGl();
    const f = frame();
    rules.uploadEffects(gl, namedPrograms().intent.uniforms, f);
    expect(handed.map(({ uniform, value }) => [uniform, value])).toEqual([
      ['uEffects[0]', f.uniforms.effects],
      ['uEffectKinds[0]', f.uniforms.effectKinds],
    ]);
  });

  it('sets the balance into the passes’ match uniforms', () => {
    const set = jest.fn();
    rules.setMatchUniforms(namedPrograms(), set);
    expect(matchUniforms(set, 'combat')).toMatchObject({
      uMaxEnergy: gameBalance.maxEnergy,
      uCombatDrain: gameBalance.combatDrainPerSec,
    });
    expect(matchUniforms(set, 'intent')).toEqual({
      uJitter: gameBalance.jitter,
      uDivideThreshold: gameBalance.divideEnergyThreshold,
    });
    expect(matchUniforms(set, 'apply')).toEqual({
      uParentShare: gameBalance.parentEnergyShare,
    });
  });
});
