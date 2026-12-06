import type { BlockCounts } from '@wolsok/feat-shared-bacteria-engine';

/** Where the block counts of a frame come from - a simulation. */
export interface BlockSource {
  /** The bacteria of each colony per block, null before the first report. */
  blockCounts(): BlockCounts | null;
}

/**
 * Milliseconds between two reads of the block counts: ten a second, enough
 * to follow a fight on the minimap and at the fronts.
 */
export const BLOCK_READ_MS = 100;

/**
 * A simulation's block counts, read at most once every
 * {@link BLOCK_READ_MS} however many readers ask for them in between - the
 * minimap and the fronts share one. The CPU simulation counts its bacteria
 * into blocks for every read in a new tick, so each reader of its own would
 * count them again.
 */
export class PacedBlockSource implements BlockSource {
  private counts: BlockCounts | null = null;
  private readAt = Number.NEGATIVE_INFINITY;

  public constructor(
    public readonly source: BlockSource,
    private readonly now: () => number = () => performance.now()
  ) {}

  /**
   * `paced` where it reads `source` already, else a new reader of it - for
   * a holder whose simulation changes from match to match.
   */
  public static over(
    paced: PacedBlockSource | null,
    source: BlockSource
  ): PacedBlockSource {
    return paced?.source === source ? paced : new PacedBlockSource(source);
  }

  /**
   * The counts last read, read afresh once the cadence passed - and on
   * every call until the source has any.
   */
  public blockCounts(): BlockCounts | null {
    const now = this.now();
    if (this.counts == null || now - this.readAt >= BLOCK_READ_MS) {
      this.counts = this.source.blockCounts();
      this.readAt = now;
    }
    return this.counts;
  }
}
