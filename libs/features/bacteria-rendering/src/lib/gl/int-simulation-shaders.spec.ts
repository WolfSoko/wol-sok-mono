import {
  INT_COLONIES,
  INT_MAX_EFFECTS,
  INT_PELLETS,
  INT_RECORD,
} from '@wolsok/feat-shared-bacteria-engine/gpu';
import {
  INT_APPLY_FRAGMENT,
  INT_INTENT_FRAGMENT,
} from './int-simulation-shaders';
import {
  LOSER_SHIFT,
  MAX_EFFECTS,
  MAX_GPU_COLONIES,
  MAX_PELLETS,
  POISONED,
  RECORD_MASK,
} from './simulation-shaders';

describe('integer simulation shaders', () => {
  it('take as many colonies, pellets and effects as the float ones', () => {
    expect(INT_COLONIES).toBe(MAX_GPU_COLONIES);
    expect(INT_PELLETS).toBe(MAX_PELLETS);
    expect(INT_MAX_EFFECTS).toBe(MAX_EFFECTS);
  });

  it('work a bacterium’s intent out in the intent pass alone', () => {
    // The apply pass asks for nine intents a cell: worked out there, as
    // they once were, they cost most of a tick.
    expect(INT_INTENT_FRAGMENT).toContain('int moveIntent(');
    expect(INT_APPLY_FRAGMENT).not.toContain('int moveIntent(');
    expect(INT_APPLY_FRAGMENT).toContain('uIntents');
  });

  it('share the event record with the reference', () => {
    expect(INT_RECORD).toEqual({
      mask: RECORD_MASK,
      loserShift: LOSER_SHIFT,
      poisoned: POISONED,
    });
  });
});
