// The rounds of the engine benchmark and the process that plays one of them.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  MAX_ROUNDS,
  measureInRounds,
  MIN_ROUNDS,
  playInProcess,
} from './bench-rounds.mjs';

const folder = mkdtempSync(join(tmpdir(), 'bench-rounds-test-'));
after(() => rmSync(folder, { recursive: true, force: true }));

const RESULTS = { reference: { ticks: 1 }, current: { ticks: 1 } };
const FIXTURES = [
  { name: 'calm', pairs: 3 },
  { name: 'wild', pairs: 3 },
];

/** Plays without a process: `wild` scatters widely, `calm` not at all. */
function fakeRound(calls) {
  return ({ currentFirst, fixtures, heap }) => {
    calls.push({ currentFirst, heap, names: fixtures.map(({ name }) => name) });
    return fixtures.map(({ name }) => ({
      name,
      results: RESULTS,
      heap: heap ? 7 : null,
      pairs: [0.5, 1, 1.5].map((ratio) => ({
        reference: 100,
        current: name === 'calm' ? 100 : 100 * ratio,
      })),
    }));
  };
}

void test('every round plays both load orders', () => {
  const calls = [];
  measureInRounds(FIXTURES, fakeRound(calls));
  assert.deepEqual(
    calls.slice(0, 4).map(({ currentFirst }) => currentFirst),
    [false, true, false, true]
  );
});

void test('settled fixtures sit out the rounds after the least number', () => {
  const calls = [];
  const { rounds, entries } = measureInRounds(FIXTURES, fakeRound(calls));
  assert.equal(rounds, MAX_ROUNDS);
  assert.equal(calls.length, 2 * MAX_ROUNDS);
  const calmCalls = calls.filter(({ names }) => names.includes('calm'));
  assert.equal(calmCalls.length, 2 * MIN_ROUNDS);
  assert.equal(entries[0].pairs.length, 3 * 2 * MIN_ROUNDS);
  assert.equal(entries[1].pairs.length, 3 * 2 * MAX_ROUNDS);
});

void test('the heap is measured once and every result is kept', () => {
  const calls = [];
  const { entries } = measureInRounds([FIXTURES[0]], fakeRound(calls));
  assert.equal(calls.filter(({ heap }) => heap).length, 1);
  assert.equal(entries[0].heap, 7);
  assert.equal(entries[0].results.length, 2 * MIN_ROUNDS);
});

void test('a fixture without pairs is not played again', () => {
  const calls = [];
  const { entries } = measureInRounds([FIXTURES[0]], (round) => {
    calls.push(round);
    return [{ name: 'calm', results: RESULTS, heap: null, pairs: [] }];
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(entries[0].pairs, []);
});

/** A stub engine whose `playReplay` has the given body. */
function stubEngine(name, body) {
  const file = join(folder, `${name}.mjs`);
  writeFileSync(
    file,
    `export const BALANCE_VERSION = 7;
export const GPU_INT_REPLAY_VERSION = 9;
export const parseReplay = (raw) => raw;
export function playReplay(replay) { ${body} }
`
  );
  return file;
}

const replayFile = join(folder, 'replay.json');
writeFileSync(replayFile, JSON.stringify({ header: { balanceVersion: 1 } }));
const REPORTS_HEADER =
  'return { checksum: 1, ticks: 2, outcome: JSON.stringify(replay.header) };';

function playStubs(current, fixture = {}) {
  const [part] = playInProcess({
    engines: {
      reference: stubEngine('reference', REPORTS_HEADER),
      current: stubEngine('current', current),
    },
    currentFirst: true,
    heap: false,
    fixtures: [{ name: 'stub', file: replayFile, pairs: 3, ...fixture }],
  });
  return part;
}

void test("a process times the pairs on the engine's own balance", () => {
  const part = playStubs(REPORTS_HEADER);
  assert.equal(part.pairs.length, 3);
  assert.ok(part.pairs.every((p) => p.reference >= 0 && p.current >= 0));
  assert.deepEqual(part.results.current, part.results.reference);
  assert.deepEqual(JSON.parse(part.results.current.outcome), {
    balanceVersion: 7,
  });
});

void test('a gpu-int fixture is played on that simulation', () => {
  const part = playStubs(REPORTS_HEADER, { gpuInt: true });
  assert.deepEqual(JSON.parse(part.results.current.outcome), {
    balanceVersion: 7,
    version: 9,
    simulation: 'gpu-int',
  });
});

void test('an engine that throws or refuses a fixture yields no result', () => {
  for (const body of ["throw new Error('stub');", 'return null;']) {
    const part = playStubs(body);
    assert.equal(part.results.current, null);
    assert.notEqual(part.results.reference, null);
    assert.deepEqual(part.pairs, []);
  }
});

void test('what an engine prints does not disturb the result', () => {
  const part = playStubs(`console.log('noise'); ${REPORTS_HEADER}`);
  assert.equal(part.pairs.length, 3);
});
