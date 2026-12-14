import {
  canStepBack,
  canStepForward,
  MAX_STEPS,
  recordStep,
  stepBack,
  stepForward,
} from './shader-steps';

describe('shader steps', () => {
  const start = { steps: ['a'], step: 0 };

  it('appends an edit as the new shown step', () => {
    expect(recordStep(start, 'b')).toEqual({ steps: ['a', 'b'], step: 1 });
  });

  it('adds nothing for the code already shown', () => {
    expect(recordStep(start, 'a')).toBe(start);
  });

  it('drops the later steps when editing an earlier one', () => {
    const back = stepBack({ steps: ['a', 'b', 'c'], step: 2 });

    expect(recordStep(back, 'd')).toEqual({ steps: ['a', 'b', 'd'], step: 2 });
  });

  it(`keeps at most ${MAX_STEPS} steps, dropping the oldest`, () => {
    const full = {
      steps: Array.from({ length: MAX_STEPS }, (_, i) => `${i}`),
      step: MAX_STEPS - 1,
    };

    const next = recordStep(full, 'new');

    expect(next.steps).toHaveLength(MAX_STEPS);
    expect(next.steps[0]).toBe('1');
    expect(next.steps[next.step]).toBe('new');
  });

  it('steps back and forward within the saved steps', () => {
    const three = { steps: ['a', 'b', 'c'], step: 2 };

    expect(stepBack(three).step).toBe(1);
    expect(stepForward(stepBack(three)).step).toBe(2);
  });

  it('stays put at either end', () => {
    expect(canStepBack(start)).toBe(false);
    expect(canStepForward(start)).toBe(false);
    expect(stepBack(start)).toBe(start);
    expect(stepForward(start)).toBe(start);
  });
});
