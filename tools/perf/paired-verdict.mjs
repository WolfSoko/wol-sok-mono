// The verdict rules of the engine benchmark (ADR 0014, gate 2). A play times
// the reference engine and the current one side by side; its ratio is the
// current one's time over the reference's. Each process counts once, with the
// median of its plays, since what is particular to a process (how V8 came to
// optimise the engines) is in all of its plays.

/** Above this much slower than the reference a fixture fails the gate. */
export const FAIL_ABOVE = 0.2;
/** Above this much it warns, and below its negative it asks for a new reference. */
export const WARN_ABOVE = 0.1;
/** The widest margin a verdict may rest on: half the warn threshold. */
export const MAX_MARGIN = 0.05;

/** Half the width of a 95% interval, in standard errors. */
const Z_95 = 1.96;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The median change over the processes' ratios, with the 95% confidence
 * interval of that median from their order statistics, which assumes nothing
 * about how the noise is distributed. Fewer than six have an endless one.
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

/** Whether the ratios are precise enough to judge, whatever the verdict is. */
export function isSettled({ margin }) {
  return margin <= MAX_MARGIN;
}

/** What one process says: the median ratio of its plays. */
export function processRatio(plays) {
  return median(plays.map(({ reference, current }) => current / reference));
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

/** `entry` with its change and its verdict; every process's play counts. */
export function judge(entry) {
  const row = { ...entry, ...pairedChange(entry.ratios) };
  if (entry.results.some(({ current }) => !current)) {
    return { ...row, verdict: 'does not play' };
  }
  if (entry.results.some(({ reference }) => !reference)) {
    return { ...row, verdict: 'the reference does not play it' };
  }
  const plays = entry.results.flatMap(({ reference, current }) => [
    JSON.stringify(reference),
    JSON.stringify(current),
  ]);
  const sameResult = new Set(plays).size === 1;
  return { ...row, verdict: verdictOf({ ...row, sameResult }) };
}

const PASSING = new Set([
  'ok',
  'slower: warns',
  'faster: renew the reference',
  'too noisy',
]);

export function passes({ verdict }) {
  return PASSING.has(verdict);
}
