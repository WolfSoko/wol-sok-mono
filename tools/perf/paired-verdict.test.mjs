// The verdict rules of the engine benchmark (ADR 0014, gate 2).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isSettled,
  MAX_MARGIN,
  pairedChange,
  verdictOf,
} from './paired-verdict.mjs';

/** `count` ratios spread evenly from `center - spread` to `center + spread`. */
function ratiosAround(center, spread, count = 20) {
  return Array.from(
    { length: count },
    (_, i) => center - spread + (2 * spread * i) / (count - 1)
  );
}

function verdictAt(center, spread, sameResult = true) {
  return verdictOf({
    ...pairedChange(ratiosAround(center, spread)),
    sameResult,
  });
}

void test('the change is the median of the pair ratios, less one', () => {
  assert.equal(pairedChange([1, 1.5, 1.25, 1, 9, 1.5, 1.25]).change, 0.25);
  assert.equal(pairedChange([1, 1, 1, 1.5, 1.5, 1.5]).change, 0.25);
});

void test('the interval holds the order statistics around the median', () => {
  // 95% of the time the median of 20 lies between the 6th and the 15th.
  const ratios = Array.from({ length: 20 }, (_, i) => i + 1);
  const { low, high, margin } = pairedChange(ratios);
  assert.deepEqual({ low, high, margin }, { low: 5, high: 14, margin: 4.5 });
});

void test('the order of the pairs does not matter', () => {
  const ratios = ratiosAround(1.1, 0.05);
  assert.deepEqual(pairedChange(ratios.toReversed()), pairedChange(ratios));
});

void test('one outlier moves neither the change nor the margin much', () => {
  const calm = pairedChange(ratiosAround(1, 0.02));
  const hit = pairedChange([...ratiosAround(1, 0.02).slice(1), 5]);
  assert.ok(Math.abs(hit.change - calm.change) < 0.005);
  assert.ok(hit.margin < MAX_MARGIN);
});

void test('too few pairs for an interval are never settled', () => {
  const few = pairedChange([1, 1, 1, 1, 1]);
  assert.equal(few.margin, Infinity);
  assert.equal(isSettled(few), false);
  assert.equal(verdictOf({ ...few, sameResult: true }), 'too noisy');
  assert.equal(isSettled(pairedChange([1, 1, 1, 1, 1, 1])), true);
});

void test('no pairs at all are too noisy, not a crash', () => {
  assert.equal(
    verdictOf({ ...pairedChange([]), sameResult: true }),
    'too noisy'
  );
});

void test('a calm run is judged by its change', () => {
  assert.equal(verdictAt(1, 0.04), 'ok');
  assert.equal(verdictAt(1.09, 0.04), 'ok');
  assert.equal(verdictAt(1.15, 0.04), 'slower: warns');
  assert.equal(verdictAt(1.22, 0.04), 'slower: fails');
  assert.equal(verdictAt(0.85, 0.04), 'faster: renew the reference');
});

void test('a run that scatters too much gets no verdict', () => {
  assert.equal(verdictAt(1, 0.3), 'too noisy');
  assert.equal(verdictAt(1.25, 0.3), 'too noisy');
  assert.equal(verdictAt(0.8, 0.3), 'too noisy');
});

void test('a slowdown whose whole interval is above the limit fails, noisy or not', () => {
  assert.equal(verdictAt(1.6, 0.3), 'slower: fails');
});

void test('another result is reported whatever the timing says', () => {
  assert.equal(verdictAt(1, 0.04, false), 'played differently');
  assert.equal(verdictAt(1, 0.3, false), 'played differently');
});
