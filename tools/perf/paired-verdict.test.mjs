// The verdict rules of the engine benchmark (ADR 0014, gate 2).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isSettled,
  judge,
  MAX_MARGIN,
  pairedChange,
  passes,
  processRatio,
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

void test('the change is the median of the ratios, less one', () => {
  assert.equal(pairedChange([1, 1.5, 1.25, 1, 9, 1.5, 1.25]).change, 0.25);
  assert.equal(pairedChange([1, 1, 1, 1.5, 1.5, 1.5]).change, 0.25);
});

void test('the interval holds the order statistics around the median', () => {
  // 95% of the time the median of 20 lies between the 6th and the 15th.
  const ratios = Array.from({ length: 20 }, (_, i) => i + 1);
  const { low, high, margin } = pairedChange(ratios);
  assert.deepEqual({ low, high, margin }, { low: 5, high: 14, margin: 4.5 });
});

void test('the interval of six to twelve processes', () => {
  // How many of the lowest and the highest the 95% interval leaves out.
  const leftOut = { 6: 0, 8: 0, 10: 1, 12: 2 };
  for (const [count, skipped] of Object.entries(leftOut)) {
    const ratios = Array.from({ length: Number(count) }, (_, i) => i + 1);
    const { low, high } = pairedChange(ratios);
    assert.deepEqual([low, high], [skipped, Number(count) - skipped - 1]);
  }
});

void test('the order of the ratios does not matter', () => {
  const ratios = ratiosAround(1.1, 0.05);
  assert.deepEqual(pairedChange(ratios.toReversed()), pairedChange(ratios));
});

void test('one outlier moves neither the change nor the margin much', () => {
  const calm = pairedChange(ratiosAround(1, 0.02));
  const hit = pairedChange([...ratiosAround(1, 0.02).slice(1), 5]);
  assert.ok(Math.abs(hit.change - calm.change) < 0.005);
  assert.ok(hit.margin < MAX_MARGIN);
});

void test('too few processes for an interval are never settled', () => {
  const few = pairedChange([1, 1, 1, 1, 1]);
  assert.equal(few.margin, Infinity);
  assert.equal(isSettled(few), false);
  assert.equal(verdictOf({ ...few, sameResult: true }), 'too noisy');
  assert.equal(isSettled(pairedChange([1, 1, 1, 1, 1, 1])), true);
});

void test('no ratios at all are too noisy, not a crash', () => {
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

const PLAYED = { checksum: 1, ticks: 360, outcome: null };

/** A measured fixture whose six processes all saw `ratio`. */
function measured(ratio, results) {
  return { name: 'golden', ratios: Array(6).fill(ratio), results };
}

void test('a measured fixture is judged by its processes', () => {
  const results = [{ reference: PLAYED, current: PLAYED }];
  assert.equal(judge(measured(1, results)).verdict, 'ok');
  assert.equal(judge(measured(1.3, results)).verdict, 'slower: fails');
});

void test('a fixture an engine cannot play gets a row that fails', () => {
  const noCurrent = judge({
    name: 'golden',
    ratios: [],
    results: [{ reference: PLAYED, current: null }],
  });
  const noReference = judge({
    name: 'golden',
    ratios: [],
    results: [{ reference: null, current: PLAYED }],
  });
  assert.equal(noCurrent.verdict, 'does not play');
  assert.equal(noReference.verdict, 'the reference does not play it');
  assert.equal(passes(noCurrent), false);
  assert.equal(passes(noReference), false);
});

void test('a play that differs in any process is seen', () => {
  const same = { reference: PLAYED, current: PLAYED };
  const other = { reference: PLAYED, current: { ...PLAYED, checksum: 2 } };
  const row = judge(measured(1, [same, other, same]));
  assert.equal(row.verdict, 'played differently');
  assert.equal(passes(row), false);
});

void test('warnings and noise pass, a slowdown above the limit does not', () => {
  assert.equal(passes({ verdict: 'ok' }), true);
  assert.equal(passes({ verdict: 'slower: warns' }), true);
  assert.equal(passes({ verdict: 'faster: renew the reference' }), true);
  assert.equal(passes({ verdict: 'too noisy' }), true);
  assert.equal(passes({ verdict: 'slower: fails' }), false);
});

void test("a process counts once, with the median of its plays' ratios", () => {
  const plays = [
    { reference: 100, current: 110 },
    { reference: 200, current: 200 },
    { reference: 100, current: 900 },
  ];
  assert.equal(processRatio(plays), 1.1);
});
