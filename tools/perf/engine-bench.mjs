// The engine benchmark (ADR 0014, gate 2): plays fixed replays on a frozen
// reference engine and on the current one side by side, a few ticks at a
// time, and compares their times. What slows a shared worker slows both, so
// the ratio follows the code and not the machine (#3509).
//
//   node tools/perf/engine-bench.mjs                 measure and gate
//   node tools/perf/engine-bench.mjs --report-only   measure, no verdict fails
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
import { MAX_ROUNDS, measureInRounds, playInProcess } from './bench-rounds.mjs';
import { judge, passes } from './paired-verdict.mjs';

const ROOT = join(import.meta.dirname, '../..');
/**
 * The reference engine: the bundle `bundleEngine` made of an earlier commit,
 * which its first line names. Generated code, so no `.mjs`: lint, format and
 * the tsconfig check leave a `.txt` alone.
 */
const REFERENCE = join(import.meta.dirname, 'engine-reference.txt');
const PLAN_FILE = 'tools/perf/engine-bench.json';
/** What the engine's `tsconfig.json` extends, so it shapes the bundle too. */
const BASE_TSCONFIG = 'tsconfig.base.json';

/**
 * What the bench plays, as data, so the engine's `perf-inputs.spec.ts`
 * checks it against the `perf` target's inputs: the entry and how it is
 * bundled, the files its result depends on beside the bundle (`reads`: the
 * `tsconfig.json` and `package.json` of the engine and of `utils-i18n`, the
 * workspace lib it bundles, which esbuild reads, and `.nvmrc`, the Node CI
 * runs it on), and the replays timed, each with its plays per process.
 * The fixtures are the golden replay, short and small, on both rulesets
 * (`cpu` as online matches play it, `gpu-int` on `intSimulation` as ranked
 * matches are checked), and the heavy case: the largest map with neutral
 * colonies on the online grid, ten seconds into a full arena.
 */
const BENCH_PLAN = JSON.parse(readFileSync(join(ROOT, PLAN_FILE), 'utf8'));
if (
  typeof BENCH_PLAN.entry !== 'string' ||
  BENCH_PLAN.build?.bundle !== true ||
  !Array.isArray(BENCH_PLAN.fixtures) ||
  BENCH_PLAN.fixtures.length === 0 ||
  new Set(BENCH_PLAN.fixtures.map(({ name }) => name)).size !==
    BENCH_PLAN.fixtures.length ||
  !BENCH_PLAN.fixtures.every(
    ({ plays }) => Number.isInteger(plays) && plays > 0
  )
) {
  throw new Error(
    'engine-bench.json names no entry, no bundling build or no fixtures, each with a name of its own and its plays'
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

/** Runs `use` with a folder of its own, which is gone afterwards. */
function inTempFolder(use) {
  const folder = mkdtempSync(join(tmpdir(), 'engine-bench-'));
  try {
    return use(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The fixtures the engine `code` cannot play. */
function unplayable(code) {
  return inTempFolder((folder) => {
    const file = join(folder, 'engine.mjs');
    writeFileSync(file, code);
    return playInProcess({
      engines: { reference: file, current: file },
      currentFirst: false,
      heap: false,
      fixtures: absolute(BENCH_PLAN.fixtures).map((fixture) => ({
        ...fixture,
        plays: 1,
      })),
    })
      .filter(({ results }) => !results.current)
      .map(({ name }) => name);
  });
}

/** Writes the working tree's engine as the reference, named by its commit. */
async function updateReference() {
  const { code, sources } = await bundleEngine();
  const files = [...sources, ...BENCH_PLAN.reads, BASE_TSCONFIG];
  const changed = git('status', '--porcelain', '--', ...files, PLAN_FILE);
  if (changed !== '') {
    console.log(
      `No reference written: commit the engine first, the reference names its commit.\n${changed}`
    );
    return false;
  }
  const broken = unplayable(code);
  if (broken.length > 0) {
    console.log(
      `No reference written: the engine does not play ${broken.join(', ')}.`
    );
    return false;
  }
  const commit = git('log', '-1', '--format=%H', '--', ...files);
  writeFileSync(
    REFERENCE,
    `// The engine as of ${commit}, written by \`node tools/perf/engine-bench.mjs --update\`.\n${code}`
  );
  console.log(`Wrote ${REFERENCE}, the engine as of ${commit}.`);
  return true;
}

const absolute = (fixtures) =>
  fixtures.map((fixture) => ({ ...fixture, file: join(ROOT, fixture.file) }));

const percent = (value) =>
  value === null || !Number.isFinite(value)
    ? '–'
    : `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;

/** The median time of a play on `side`, for reading only. */
function typicalMs({ plays }, side) {
  const sorted = plays.map((play) => play[side]).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]?.toFixed(1) ?? '–';
}

function reportOf({ rounds, rows, seconds, referenceLine }) {
  return [
    // For reading the numbers only: the verdict does not depend on them.
    `Machine: ${cpus()[0]?.model ?? 'unknown CPU'} (${cpus().length} cores), Node ${process.version}`,
    `Reference: ${referenceLine}`,
    `Took ${seconds.toFixed(0)} s, ${rounds} of at most ${MAX_ROUNDS} rounds`,
    '',
    '| Fixture | reference ms/play | current ms/play | processes | change (median) | 95% interval | heap kept/play | verdict |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ...rows.map(
      (row) =>
        `| ${row.name} | ${typicalMs(row, 'reference')} | ${typicalMs(row, 'current')} | ${row.ratios.length} | ${percent(row.change)} | ${percent(row.low)} to ${percent(row.high)} | ${
          row.heap === null ? '–' : `${row.heap.toFixed(0)} KiB`
        } | ${row.verdict} |`
    ),
  ].join('\n');
}

/** Measures, reports and says whether the gate passes. */
async function runGate() {
  const started = performance.now();
  const { code } = await bundleEngine();
  const measured = inTempFolder((folder) => {
    const engines = {
      reference: join(folder, 'reference.mjs'),
      current: join(folder, 'current.mjs'),
    };
    copyFileSync(REFERENCE, engines.reference);
    writeFileSync(engines.current, code);
    return measureInRounds(absolute(BENCH_PLAN.fixtures), (round) =>
      playInProcess({ ...round, engines })
    );
  });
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
  const failing = rows.filter((row) => !passes(row));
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
