import { LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import {
  APPLY_FRAGMENT,
  INTENT_FRAGMENT,
  MAX_GPU_COLONIES,
} from './simulation-shaders';

describe('simulation shaders', () => {
  it('work a bacterium’s intent out in the intent pass alone', () => {
    expect(INTENT_FRAGMENT).toContain('int moveIntent(');
    expect(APPLY_FRAGMENT).not.toContain('int moveIntent(');
    expect(APPLY_FRAGMENT).toContain('uIntents');
  });

  it('has room on the GPU for the colonies of every level, neutral ones included', () => {
    for (const level of LEVELS) {
      expect(2 + (level.neutrals?.length ?? 0)).toBeLessThanOrEqual(
        MAX_GPU_COLONIES
      );
    }
  });
});
