// One process of the engine benchmark (bench-rounds.mjs starts it): loads
// the reference engine and the current one, in the order it is told, plays
// each fixture on both side by side and writes the times to `out` as JSON.
//
//   node engine-bench-round.mjs '{"engines": {"reference": "…", "current": "…"},
//     "currentFirst": false, "fixtures": […], "heap": true, "out": "…"}'
//
// The engine loaded second can run some percent slower for the life of its
// process, so bench-rounds.mjs pools processes of both orders.
import { deepStrictEqual } from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** A few milliseconds of work; whole plays in turn were too coarse (#3509). */
const TICKS_PER_TURN = 5;
/** Plays a heap measurement averages over: a leak adds up, noise does not. */
const HEAP_PLAYS = 3;

const { engines, currentFirst, fixtures, heap, out } = JSON.parse(
  process.argv[2]
);
const ORDER = currentFirst
  ? ['current', 'reference']
  : ['reference', 'current'];

/** An engine that failed on a fixture, so its side gets no result. */
class EngineFailure extends Error {
  constructor(side, cause) {
    super(`the ${side} engine failed`, { cause });
    this.side = side;
  }
}

/** Runs `work` of `side`'s engine and names that side in what it throws. */
function onSide(side, work) {
  try {
    return work();
  } catch (error) {
    throw new EngineFailure(side, error);
  }
}

const loaded = {};
for (const side of ORDER) {
  try {
    loaded[side] = await import(pathToFileURL(engines[side]).href);
  } catch (error) {
    // Every fixture then has no result on this side, which the report shows.
    console.error(`The ${side} engine does not load:`, error);
  }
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

function timed(work) {
  const start = performance.now();
  const result = work();
  return { result, ms: performance.now() - start };
}

const resultOf = ({ checksum, ticks, outcome }) => ({
  checksum,
  ticks,
  outcome,
});

/**
 * Plays the replay once on both engines side by side, a few ticks at a time
 * and each engine first in turn, and returns the milliseconds each took. So
 * whatever slows the machine for longer than a few ticks slows both (#3509).
 * Throws an `EngineFailure` when an engine does, or when it ends otherwise
 * than in one go: its time would then be that of another match.
 */
function playSideBySide(replays, results, order) {
  const ms = { reference: 0, current: 0 };
  const runs = {};
  const timedOn = (side, work) => {
    const { result, ms: took } = timed(() => onSide(side, work));
    ms[side] += took;
    return result;
  };
  for (const side of order) {
    runs[side] = timedOn(side, () => loaded[side].replayRun(replays[side]));
  }
  let turn = order;
  let playing = true;
  while (playing) {
    playing = false;
    for (const side of turn) {
      const played = timedOn(side, () => runs[side].advance(TICKS_PER_TURN));
      playing ||= played > 0;
    }
    turn = turn.toReversed();
  }
  for (const side of order) {
    onSide(side, () => {
      deepStrictEqual(resultOf(runs[side].result()), results[side]);
      runs[side].dispose();
    });
  }
  return ms;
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

/**
 * The fixture's replay and what playing it comes to on this engine, `null`
 * where the engine cannot: a failed row in the report, not a crash.
 */
function tryPlay(engine, fixture) {
  try {
    const replay = replayOf(engine, fixture);
    const result = replay && engine.playReplay(replay);
    return {
      replay,
      result: result && resultOf(result),
    };
  } catch (error) {
    console.error(`${fixture.name} does not play:`, error);
    return { replay: null, result: null };
  }
}

/** The fixture's plays, none when an engine fails on the way. */
function timePlays(fixture, replays, results) {
  const plays = [];
  try {
    for (let i = 0; i < fixture.plays; i++) {
      const order = i % 2 === 0 ? ORDER : ORDER.toReversed();
      plays.push(playSideBySide(replays, results, order));
    }
    return plays;
  } catch (error) {
    if (!(error instanceof EngineFailure)) {
      throw error;
    }
    console.error(`${fixture.name} does not play step by step:`, error);
    results[error.side] = null;
    return [];
  }
}

function measure(fixture) {
  const replays = {};
  const results = {};
  // These plays are the warm-up too.
  for (const side of ORDER) {
    const { replay, result } = tryPlay(loaded[side], fixture);
    replays[side] = replay;
    results[side] = result;
  }
  const plays =
    results.reference && results.current
      ? timePlays(fixture, replays, results)
      : [];
  return { name: fixture.name, results, plays, replay: replays.current };
}

const measured = fixtures.map(measure);
// After all the timing, so the extra plays and collections touch none of it.
const report = measured.map(({ replay, ...entry }) => ({
  ...entry,
  heap:
    heap && entry.results.current
      ? heapKeptKiB(() => loaded.current.playReplay(replay))
      : null,
}));
writeFileSync(out, JSON.stringify(report));
