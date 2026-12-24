// The engine benchmark (ADR 0014, gate 2): plays fixed replays on a frozen
// reference engine and on the current one in turn, and compares their times
// pair by pair. What slows a shared worker slows both plays of a pair, so
// the ratio follows the code and not the machine (#3509).
//
//   node tools/perf/engine-bench.mjs                 measure and gate
//   node tools/perf/engine-bench.mjs --report-only   measure, never fail
//   node tools/perf/engine-bench.mjs --update        write the reference
//
// With `node --expose-gc` it also reports the heap a play keeps once it is
// over, a sign of a leak in the engine (reported, not gated).
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { isSettled, pairedChange, verdictOf } from './paired-verdict.mjs';

const ROOT = join(import.meta.dirname, '../..');
const ROUND = join(import.meta.dirname, 'engine-bench-round.mjs');
/**
 * The reference engine: the bundle `bundleEngine` made of an earlier commit,
 * which its first line names. Generated code, so no `.mjs`: lint, format and
 * the tsconfig check leave a `.txt` alone.
 */
const REFERENCE = join(import.meta.dirname, 'engine-reference.txt');
/** A noisy worker gets this many rounds to settle every fixture. */
const MAX_ROUNDS = 4;

/**
 * What the bench plays, as data, so the engine's `perf-inputs.spec.ts`
 * checks it against the `perf` target's inputs: the entry and how it is
 * bundled, the files its result depends on beside the bundle (`reads`: the
 * `tsconfig.json` and `package.json` of the engine and of `utils-i18n`, the
 * workspace lib it bundles, which esbuild reads, and `.nvmrc`, the Node CI
 * runs it on), and the replays timed, each with its pairs per process.
 * The fixtures are the golden replay, short and small, on both rulesets
 * (`cpu` as online matches play it, `gpu-int` on `intSimulation` as ranked
 * matches are checked), and the heavy case: the largest map with neutral
 * colonies on the online grid, ten seconds into a full arena.
 */
const BENCH_PLAN = JSON.parse(
  readFileSync(join(import.meta.dirname, 'engine-bench.json'), 'utf8')
);
if (
  typeof BENCH_PLAN.entry !== 'string' ||
  BENCH_PLAN.build?.bundle !== true ||
  !Array.isArray(BENCH_PLAN.fixtures)
) {
  throw new Error(
    'engine-bench.json names no entry, no bundling build or no fixtures'
  );
}

const args = new Set(process.argv.slice(2));

/** Bundles the engine of the working tree; the reference is made the same way. */
async function bundleEngine() {
  const { outputFiles, metafile } = await build({
    ...BENCH_PLAN.build,
    absWorkingDir: ROOT,
    entryPoints: [BENCH_PLAN.entry],
    metafile: true,
    write: false,
    logLevel: 'silent',
  });
  return { code: outputFiles[0].text, sources: Object.keys(metafile.inputs) };
}

function git(...gitArgs) {
  return execFileSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** Writes the working tree's engine as the reference, named by its commit. */
async function updateReference() {
  const { code, sources } = await bundleEngine();
  const files = [...sources, ...BENCH_PLAN.reads];
  const changed = git('status', '--porcelain', '--', ...files);
  if (changed !== '') {
    console.log(
      `No reference written: commit the engine first, the reference names its commit.\n${changed}`
    );
    return false;
  }
  const commit = git('log', '-1', '--format=%H', '--', ...sources);
  writeFileSync(
    REFERENCE,
    `// The engine as of ${commit}, written by \`node tools/perf/engine-bench.mjs --update\`.\n${code}`
  );
  console.log(`Wrote ${REFERENCE}, the engine as of ${commit}.`);
  return true;
}

/** Times `fixtures` in a process of its own and returns what it measured. */
function playRound(engines, currentFirst, fixtures, heap) {
  const plan = {
    engines,
    currentFirst,
    heap,
    fixtures: fixtures.map((fixture) => ({
      ...fixture,
      file: join(ROOT, fixture.file),
    })),
  };
  return JSON.parse(
    execFileSync(
      process.execPath,
      [...process.execArgv, ROUND, JSON.stringify(plan)],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
    )
  );
}

const changeOf = ({ pairs }) =>
  pairedChange(pairs.map(({ reference, current }) => current / reference));

/**
 * Plays rounds, one process per load order each, until every fixture is
 * settled or `MAX_ROUNDS` are over. Whether to go on depends on the margin
 * alone, never on the change, or the bench would stop at a result it likes.
 */
function measure(engines) {
  const measured = new Map(
    BENCH_PLAN.fixtures.map(({ name }) => [name, { name, pairs: [] }])
  );
  let open = BENCH_PLAN.fixtures;
  let rounds = 0;
  while (open.length > 0 && rounds < MAX_ROUNDS) {
    for (const currentFirst of [false, true]) {
      const heap = rounds === 0 && !currentFirst;
      for (const part of playRound(engines, currentFirst, open, heap)) {
        const entry = measured.get(part.name);
        entry.pairs.push(...part.pairs);
        entry.results = part.results;
        entry.heap ??= part.heap;
      }
    }
    rounds += 1;
    open = open.filter(({ name }) => {
      const entry = measured.get(name);
      // A fixture an engine cannot play yields no pairs, now or later.
      return entry.pairs.length > 0 && !isSettled(changeOf(entry));
    });
  }
  return { rounds, entries: [...measured.values()] };
}

/** A fixture an engine cannot play is a failed row, not a crash, so
 * `--report-only` still reports it. */
function judge(entry) {
  const { reference, current } = entry.results;
  const change = changeOf(entry);
  if (!current) {
    return { ...entry, ...change, verdict: 'does not play' };
  }
  if (!reference) {
    return { ...entry, ...change, verdict: 'the reference does not play it' };
  }
  const sameResult = JSON.stringify(reference) === JSON.stringify(current);
  return { ...entry, ...change, verdict: verdictOf({ ...change, sameResult }) };
}

const percent = (value) =>
  value === null || !Number.isFinite(value)
    ? '–'
    : `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;

const fastest = (entry, side) =>
  entry.pairs.length === 0
    ? '–'
    : Math.min(...entry.pairs.map((pair) => pair[side])).toFixed(1);

function reportOf({ rounds, rows, seconds, referenceLine }) {
  return [
    // For reading the numbers only: the verdict does not depend on them.
    `Machine: ${cpus()[0]?.model ?? 'unknown CPU'} (${cpus().length} cores), Node ${process.version}`,
    `Reference: ${referenceLine}`,
    `Took ${seconds.toFixed(0)} s, ${rounds} of at most ${MAX_ROUNDS} rounds`,
    '',
    '| Fixture | reference ms (fastest) | current ms (fastest) | pairs | change (median) | 95% interval | heap kept/play | verdict |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ...rows.map(
      (row) =>
        `| ${row.name} | ${fastest(row, 'reference')} | ${fastest(row, 'current')} | ${row.pairs.length} | ${percent(row.change)} | ${percent(row.low)} to ${percent(row.high)} | ${
          row.heap === null ? '–' : `${row.heap.toFixed(0)} KiB`
        } | ${row.verdict} |`
    ),
  ].join('\n');
}

/** Measures, reports and says whether the gate passes. */
async function runGate() {
  const started = performance.now();
  const folder = mkdtempSync(join(tmpdir(), 'engine-bench-'));
  const engines = {
    reference: join(folder, 'reference.mjs'),
    current: join(folder, 'current.mjs'),
  };
  let measured;
  try {
    copyFileSync(REFERENCE, engines.reference);
    writeFileSync(engines.current, (await bundleEngine()).code);
    measured = measure(engines);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const rows = measured.entries.map(judge);
  const report = reportOf({
    rounds: measured.rounds,
    rows,
    seconds: (performance.now() - started) / 1000,
    referenceLine: readFileSync(REFERENCE, 'utf8')
      .split('\n', 1)[0]
      .replace(/^\/\/ /, ''),
  });
  console.log(`\nEngine benchmark (ADR 0014, gate 2)\n\n${report}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Engine benchmark\n\n${report}\n`
    );
  }
  const PASSING = [
    'ok',
    'slower: warns',
    'faster: renew the reference',
    'too noisy',
  ];
  const failing = rows.filter((row) => !PASSING.includes(row.verdict));
  if (failing.length > 0) {
    console.log(
      `${failing.map((row) => `${row.name}: ${row.verdict}`).join('; ')}.` +
        ' A change of play or a slowdown you want takes a new reference, in a' +
        ' perf commit of its own that quotes this table (--update writes it).'
    );
  }
  return failing.length === 0;
}

if (args.has('--update')) {
  process.exitCode = (await updateReference()) ? 0 : 1;
} else if (!(await runGate())) {
  if (args.has('--report-only')) {
    console.log('Report only (ADR 0014): not failing.');
  } else {
    process.exitCode = 1;
  }
}
