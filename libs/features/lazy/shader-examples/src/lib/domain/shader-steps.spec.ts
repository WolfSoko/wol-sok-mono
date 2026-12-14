import {
  canStepBack,
  canStepForward,
  MAX_STEPS,
  MAX_STEPS_LENGTH,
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

  it(`keeps the steps' code under ${MAX_STEPS_LENGTH} characters, dropping the oldest`, () => {
    const big = 'x'.repeat(MAX_STEPS_LENGTH / 4);
    const four = { steps: [big, big, big, big], step: 3 };

    const next = recordStep(four, 'y');

    expect(next.steps).toEqual([big, big, big, 'y']);
    expect(next.step).toBe(3);
  });

  it('keeps the newest step even when it alone is over the limit', () => {
    const huge = 'x'.repeat(MAX_STEPS_LENGTH + 1);

    expect(recordStep(start, huge)).toEqual({ steps: [huge], step: 0 });
  });
});
