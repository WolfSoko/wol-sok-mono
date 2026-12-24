// The rounds of the engine benchmark and the process that plays one of them.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  MAX_ROUNDS,
  measureInRounds,
  playInProcess,
  unplayable,
} from './bench-rounds.mjs';

const folder = mkdtempSync(join(tmpdir(), 'bench-rounds-test-'));
after(() => rmSync(folder, { recursive: true, force: true }));

const RESULTS = { reference: { ticks: 1 }, current: { ticks: 1 } };
const FIXTURES = [
  { name: 'calm', plays: 3 },
  { name: 'wild', plays: 3 },
];

/** An interval takes six processes, so nothing settles before this. */
const FEWEST_ROUNDS = 3;

/** Plays without a process: `wild` scatters between processes, `calm` not. */
function fakeRound(calls) {
  return ({ currentFirst, fixtures, heap }) => {
    calls.push({ currentFirst, heap, names: fixtures.map(({ name }) => name) });
    const wild = calls.length % 2 === 0 ? 150 : 50;
    return fixtures.map(({ name }) => ({
      name,
      results: RESULTS,
      heap: heap ? 7 : null,
      plays: [{ reference: 100, current: name === 'calm' ? 100 : wild }],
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

void test('settled fixtures sit out the later rounds', () => {
  const calls = [];
  const { rounds, entries } = measureInRounds(FIXTURES, fakeRound(calls));
  assert.equal(rounds, MAX_ROUNDS);
  assert.equal(calls.length, 2 * MAX_ROUNDS);
  const calmCalls = calls.filter(({ names }) => names.includes('calm'));
  assert.equal(calmCalls.length, 2 * FEWEST_ROUNDS);
  assert.equal(entries[0].ratios.length, 2 * FEWEST_ROUNDS);
  assert.equal(entries[1].ratios.length, 2 * MAX_ROUNDS);
});

void test('the heap is measured once and every result is kept', () => {
  const calls = [];
  const { entries } = measureInRounds([FIXTURES[0]], fakeRound(calls));
  assert.equal(calls.filter(({ heap }) => heap).length, 1);
  assert.equal(entries[0].heap, 7);
  assert.equal(entries[0].results.length, 2 * FEWEST_ROUNDS);
});

void test('a fixture without plays is not played again', () => {
  const calls = [];
  const { entries } = measureInRounds([FIXTURES[0]], (round) => {
    calls.push(round);
    return [{ name: 'calm', results: RESULTS, heap: null, plays: [] }];
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(entries[0].ratios, []);
});

const RESULT =
  '{ checksum: 1, ticks: 2, outcome: JSON.stringify(replay.header) }';
const REPORTS_HEADER = `return ${RESULT};`;

/**
 * A stub engine whose `playReplay` has the given body, and whose stepwise
 * run lasts 12 ticks and logs each step in `globalThis.steps`.
 */
function stubEngine(name, body, { result = RESULT, step = '' } = {}) {
  const file = join(folder, `${name}.mjs`);
  writeFileSync(
    file,
    `export const BALANCE_VERSION = 7;
export const GPU_INT_REPLAY_VERSION = 9;
export const parseReplay = (raw) => raw;
export function playReplay(replay) { ${body} }
export function replayRun(replay) {
  let left = 12;
  return {
    advance(ticks) {
      ${step}
      const played = Math.min(ticks, left);
      left -= played;
      (globalThis.steps ??= []).push('${name}:' + played);
      return played;
    },
    result: () => (${result}),
    dispose() {},
  };
}
`
  );
  return file;
}

const replayFile = join(folder, 'replay.json');
writeFileSync(replayFile, JSON.stringify({ header: { balanceVersion: 1 } }));

function playStubs(current, fixture = {}) {
  const [part] = playInProcess({
    engines: {
      reference: stubEngine('reference', REPORTS_HEADER),
      current: stubEngine('current', current),
    },
    currentFirst: true,
    heap: false,
    fixtures: [{ name: 'stub', file: replayFile, plays: 3, ...fixture }],
  });
  return part;
}

void test("a process times the plays on the engine's own balance", () => {
  const part = playStubs(REPORTS_HEADER);
  assert.equal(part.plays.length, 3);
  assert.ok(part.plays.every((p) => p.reference >= 0 && p.current >= 0));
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
    assert.deepEqual(part.plays, []);
  }
});

void test('what an engine prints does not disturb the result', () => {
  const part = playStubs(`console.log('noise'); ${REPORTS_HEADER}`);
  assert.equal(part.plays.length, 3);
});

void test('the engines take turns every few ticks, each first in turn', () => {
  // The steps are kept on the process, so the second fixture reports those
  // the first one's timing took.
  const reports = (name) =>
    stubEngine(
      name,
      'globalThis.seen ??= globalThis.steps && [...globalThis.steps];' +
        'return { checksum: 1, ticks: 2, outcome: globalThis.seen };',
      { result: '{ checksum: 1, ticks: 2, outcome: globalThis.seen }' }
    );
  const fixture = { name: 'first', file: replayFile, plays: 1 };
  const [, second] = playInProcess({
    engines: { reference: reports('reference'), current: reports('current') },
    currentFirst: false,
    heap: false,
    fixtures: [fixture, { ...fixture, name: 'second' }],
  });
  assert.deepEqual(second.results.current.outcome, [
    'reference:5',
    'current:5',
    'current:5',
    'reference:5',
    'reference:2',
    'current:2',
    'current:0',
    'reference:0',
  ]);
});

/** One process with a sound reference and the given current engine. */
function playAgainst(current) {
  const [part] = playInProcess({
    engines: { reference: stubEngine('reference', REPORTS_HEADER), current },
    currentFirst: false,
    heap: true,
    fixtures: [{ name: 'stub', file: replayFile, plays: 2 }],
  });
  return part;
}

function assertOnlyReferencePlays(part) {
  assert.equal(part.results.current, null);
  assert.notEqual(part.results.reference, null);
  assert.deepEqual(part.plays, []);
}

void test('an engine that throws step by step yields no result', () => {
  assertOnlyReferencePlays(
    playAgainst(
      stubEngine('throws', REPORTS_HEADER, { step: "throw new Error('stub');" })
    )
  );
});

void test('an engine that ends otherwise step by step yields no result', () => {
  assertOnlyReferencePlays(
    playAgainst(
      stubEngine('drifts', REPORTS_HEADER, {
        result: '{ checksum: 3, ticks: 1, outcome: null }',
      })
    )
  );
});

void test('an engine without a stepwise run yields no result', () => {
  const file = join(folder, 'no-run.mjs');
  writeFileSync(
    file,
    `export const parseReplay = (raw) => raw;
export function playReplay(replay) { ${REPORTS_HEADER} }
`
  );
  assertOnlyReferencePlays(playAgainst(file));
});

void test('an engine that does not load yields no result', () => {
  const file = join(folder, 'does-not-load.mjs');
  writeFileSync(file, "throw new Error('stub');");
  assertOnlyReferencePlays(playAgainst(file));
});

void test('an engine is unplayable whichever way it fails', () => {
  const fixtures = [{ name: 'stub', file: replayFile, plays: 3 }];
  const broken = [
    stubEngine('refuses', 'return null;'),
    stubEngine('steps-throw', REPORTS_HEADER, {
      step: "throw new Error('stub');",
    }),
    stubEngine('steps-drift', REPORTS_HEADER, {
      result: '{ checksum: 3, ticks: 1, outcome: null }',
    }),
  ];
  for (const file of broken) {
    assert.deepEqual(unplayable(file, fixtures), ['stub']);
  }
  const sound = stubEngine('sound', REPORTS_HEADER);
  assert.deepEqual(unplayable(sound, fixtures), []);
});
