// The verdict rules of the engine benchmark (ADR 0014, gate 2). A pair is
// one play of the reference engine and one of the current engine right after
// each other; its ratio is the current one's time over the reference's.

/** Above this much slower than the reference a fixture fails the gate. */
export const FAIL_ABOVE = 0.2;
/** Above this much it warns, and below its negative it asks for a new reference. */
export const WARN_ABOVE = 0.1;
/**
 * The widest margin a verdict may rest on: half the warn threshold, so
 * noise alone does not reach it.
 */
export const MAX_MARGIN = 0.05;

/** Half the width of a 95% interval, in standard errors. */
const Z_95 = 1.96;

function median(sorted) {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The median change of the pairs, with the 95% confidence interval of that
 * median from their order statistics, which assumes nothing about how the
 * noise is distributed. Too few pairs for an interval have an endless one.
 */
export function pairedChange(ratios) {
  const sorted = [...ratios].sort((a, b) => a - b);
  const count = sorted.length;
  if (count === 0) {
    return { change: null, low: -Infinity, high: Infinity, margin: Infinity };
  }
  const change = median(sorted) - 1;
  const lowRank = Math.floor((count + 1) / 2 - (Z_95 * Math.sqrt(count)) / 2);
  if (lowRank < 1) {
    return { change, low: -Infinity, high: Infinity, margin: Infinity };
  }
  const low = sorted[lowRank - 1] - 1;
  const high = sorted[count - lowRank] - 1;
  return { change, low, high, margin: (high - low) / 2 };
}

/** Whether the pairs are precise enough to judge, whatever the verdict is. */
export function isSettled({ margin }) {
  return margin <= MAX_MARGIN;
}

/** The verdict on a fixture both engines played. */
export function verdictOf({ change, low, margin, sameResult }) {
  if (!sameResult) {
    return 'played differently';
  }
  // A slowdown wholly above the limit is real, however noisy the worker.
  if (low > FAIL_ABOVE) {
    return 'slower: fails';
  }
  if (!isSettled({ margin })) {
    return 'too noisy';
  }
  if (change > FAIL_ABOVE) {
    return 'slower: fails';
  }
  if (change > WARN_ABOVE) {
    return 'slower: warns';
  }
  if (change < -WARN_ABOVE) {
    return 'faster: renew the reference';
  }
  return 'ok';
}
