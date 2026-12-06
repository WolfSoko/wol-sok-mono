import { lastAccuracyLabel, lastLossLabel } from './training-labels';

describe('training labels', () => {
  it('names the last accuracy once, as a percentage', () => {
    expect(
      lastAccuracyLabel([
        { batch: 0, accuracy: 0.5, set: 'train' },
        { batch: 10, accuracy: 0.91, set: 'train' },
      ])
    ).toBe('Last accuracy: 91.00%');
  });

  it('names the last loss once, with two decimals', () => {
    expect(
      lastLossLabel([
        { batch: 0, loss: 2.1, set: 'train' },
        { batch: 1, loss: 0.3149, set: 'train' },
      ])
    ).toBe('Last loss: 0.31');
  });

  it('gives no label without values', () => {
    expect(lastAccuracyLabel([])).toBeNull();
    expect(lastLossLabel([])).toBeNull();
  });
});
