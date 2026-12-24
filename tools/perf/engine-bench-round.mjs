// One process of the engine benchmark (engine-bench.mjs starts it): loads
// the reference engine and the current one, in the order it is told, plays
// each fixture on both in turn and prints the times as JSON.
//
//   node engine-bench-round.mjs '{"engines": {"reference": "…", "current": "…"},
//     "currentFirst": false, "fixtures": […], "heap": true}'
//
// The engine loaded second can run some percent slower for the life of its
// process, so engine-bench.mjs pools processes of both orders.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Plays a heap measurement averages over: a leak adds up, noise does not. */
const HEAP_PLAYS = 3;

const { engines, currentFirst, fixtures, heap } = JSON.parse(process.argv[2]);
const ORDER = currentFirst
  ? ['current', 'reference']
  : ['reference', 'current'];

const loaded = {};
for (const side of ORDER) {
  loaded[side] = await import(pathToFileURL(engines[side]).href);
}

/**
 * The fixture's replay as this engine reads it, or `null`. Played on the
 * engine's own balance, whatever the fixture says - as the golden replay's
 * spec plays it.
 */
function replayOf(engine, fixture) {
  const replay = engine.parseReplay(
    JSON.parse(readFileSync(fixture.file, 'utf8'))
  );
  return (
    replay && {
      ...replay,
      header: {
        ...replay.header,
        balanceVersion: engine.BALANCE_VERSION,
        ...(fixture.gpuInt
          ? { version: engine.GPU_INT_REPLAY_VERSION, simulation: 'gpu-int' }
          : {}),
      },
    }
  );
}

function timed(play) {
  const start = performance.now();
  play();
  return performance.now() - start;
}

/**
 * The heap a play keeps once it is over, in KiB, where the GC can be run.
 * A few hundred KiB either way are V8's own; a leak grows with the ticks.
 */
function heapKeptKiB(play) {
  if (typeof globalThis.gc !== 'function') {
    return null;
  }
  const settled = () => {
    // Twice: one full GC can leave garbage a second one still frees.
    globalThis.gc();
    globalThis.gc();
    return process.memoryUsage().heapUsed;
  };
  const before = settled();
  for (let i = 0; i < HEAP_PLAYS; i++) {
    play();
  }
  return (settled() - before) / 1024 / HEAP_PLAYS;
}

/** What a play came to, or `null` where the engine cannot play the fixture. */
function resultOf(engine, replay) {
  const result = replay && engine.playReplay(replay);
  return (
    result && {
      checksum: result.checksum,
      ticks: result.ticks,
      outcome: result.outcome,
    }
  );
}

function measure(fixture) {
  const plays = {};
  const results = {};
  for (const side of ORDER) {
    const engine = loaded[side];
    const replay = replayOf(engine, fixture);
    results[side] = resultOf(engine, replay);
    plays[side] = () => engine.playReplay(replay);
  }
  const pairs = [];
  if (results.reference && results.current) {
    // The plays behind the results were the warm-up.
    for (let i = 0; i < fixture.pairs; i++) {
      // Every other pair the other way round, so a drift favours neither.
      const order = i % 2 === 0 ? ORDER : ORDER.toReversed();
      const pair = {};
      for (const side of order) {
        pair[side] = timed(plays[side]);
      }
      pairs.push(pair);
    }
  }
  return {
    name: fixture.name,
    results,
    pairs,
    heap: heap && results.current ? heapKeptKiB(plays.current) : null,
  };
}

process.stdout.write(JSON.stringify(fixtures.map(measure)));
