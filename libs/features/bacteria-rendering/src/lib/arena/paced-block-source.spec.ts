import type { BlockCounts } from '@wolsok/feat-shared-bacteria-engine';
import { BLOCK_READ_MS, PacedBlockSource } from './paced-block-source';
import { sideBySide } from './testing/fronts';

/** A simulation that counts its blocks afresh on every read, and tallies them. */
function countingSource(
  counts: () => BlockCounts | null = () => sideBySide(15, 15)
) {
  const source = {
    reads: 0,
    blockCounts: () => {
      source.reads++;
      return counts();
    },
  };
  return source;
}

describe('PacedBlockSource', () => {
  it('reads its source once for every reader within a cadence', () => {
    const source = countingSource();
    let now = 1000;
    const paced = new PacedBlockSource(source, () => now);

    // The minimap and the fronts, frame after frame.
    const minimap = paced.blockCounts();
    const fronts = paced.blockCounts();
    now += BLOCK_READ_MS - 1;
    paced.blockCounts();

    expect(source.reads).toBe(1);
    expect(fronts).toBe(minimap);
  });

  it('reads again once the cadence passed', () => {
    const source = countingSource();
    let now = 1000;
    const paced = new PacedBlockSource(source, () => now);
    const first = paced.blockCounts();

    now += BLOCK_READ_MS;
    const next = paced.blockCounts();

    expect(source.reads).toBe(2);
    expect(next).not.toBe(first);
  });

  it('asks again on every read until the source has counts', () => {
    let reported = false;
    const source = countingSource(() => (reported ? sideBySide(15, 15) : null));
    const paced = new PacedBlockSource(source, () => 1000);

    expect(paced.blockCounts()).toBeNull();
    reported = true;
    expect(paced.blockCounts()).not.toBeNull();
    expect(source.reads).toBe(2);
  });

  it('keeps one reader for the same source and makes one for another', () => {
    const simulation = countingSource();
    const paced = PacedBlockSource.over(null, simulation);

    expect(PacedBlockSource.over(paced, simulation)).toBe(paced);
    const next = PacedBlockSource.over(paced, countingSource());
    expect(next).not.toBe(paced);
    expect(next.source).not.toBe(simulation);
  });
});
