// The test coverage of a CI run as a table in the job summary: one row per
// project whose tests ran (or came from the cache) in the run, from the
// `lcov.info` Jest and Vitest write to `coverage/<project root>/`, and a total.
//
//   node tools/ci/coverage-summary.mjs [--coverage-dir=coverage]
//
// Appends to $GITHUB_STEP_SUMMARY where it is set, else prints. Finds no
// report: says so and exits 0, as a run may test nothing.
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

const ROOT = join(dirname(import.meta.filename), '../..');

/** What lcov counts, as found/hit pairs. */
const MEASURES = [
  { key: 'lines', found: 'LF', hit: 'LH' },
  { key: 'branches', found: 'BRF', hit: 'BRH' },
  { key: 'functions', found: 'FNF', hit: 'FNH' },
];

/** The totals of an `lcov.info`: `{ lines: { found, hit }, ... }`. */
export function parseLcov(text) {
  const totals = emptyTotals();
  for (const line of text.split(/\r?\n/)) {
    const [tag, value] = line.split(':');
    for (const { key, found, hit } of MEASURES) {
      if (tag === found) totals[key].found += Number(value);
      if (tag === hit) totals[key].hit += Number(value);
    }
  }
  return totals;
}

/** `totals` summed over `all`. */
export function sumTotals(all) {
  const sum = emptyTotals();
  for (const totals of all) {
    for (const { key } of MEASURES) {
      sum[key].found += totals[key].found;
      sum[key].hit += totals[key].hit;
    }
  }
  return sum;
}

/** `hit` of `found` as a percentage with one decimal; `–` for nothing found. */
export function percent({ found, hit }) {
  return found === 0 ? '–' : `${((hit / found) * 100).toFixed(1)} %`;
}

/** The Markdown of the summary for `rows` (`{ project, totals }`). */
export function summaryMarkdown(rows) {
  if (rows.length === 0) {
    return '## Test coverage\n\nNo coverage report in this run.\n';
  }
  const sorted = [...rows].sort((a, b) => a.project.localeCompare(b.project));
  const total = sumTotals(sorted.map((row) => row.totals));
  const line = (name, totals) =>
    `| ${name} | ${MEASURES.map(({ key }) => percent(totals[key])).join(' | ')} |`;
  return [
    '## Test coverage',
    '',
    `${sorted.length} projects with a coverage report in this run (tested or restored from the cache).`,
    '',
    '| Project | Lines | Branches | Functions |',
    '| --- | ---: | ---: | ---: |',
    ...sorted.map((row) => line(row.project, row.totals)),
    line('**Total**', total),
    '',
  ].join('\n');
}

/** One line for the log: how many projects, and their total lines. */
export function summaryLine(rows) {
  if (rows.length === 0) return 'Test coverage: no report in this run';
  const total = sumTotals(rows.map((row) => row.totals));
  return `Test coverage: ${rows.length} projects, lines ${percent(total.lines)}`;
}

/** False for a report of a project without tests, which counts nothing. */
export function countsLines(row) {
  return row.totals.lines.found > 0;
}

function emptyTotals() {
  return Object.fromEntries(
    MEASURES.map(({ key }) => [key, { found: 0, hit: 0 }])
  );
}

/** The project whose root is `root`, by its `project.json`, else the root. */
function projectName(root) {
  const file = join(ROOT, root, 'project.json');
  if (!existsSync(file)) return root;
  return JSON.parse(readFileSync(file, 'utf8')).name ?? root;
}

function main() {
  const { values } = parseArgs({
    options: { 'coverage-dir': { type: 'string', default: 'coverage' } },
  });
  const coverageDir = join(ROOT, values['coverage-dir']);
  const reports = existsSync(coverageDir)
    ? readdirSync(coverageDir, { recursive: true })
        .filter((file) => file.split(sep).at(-1) === 'lcov.info')
        .map((file) => join(coverageDir, file))
    : [];
  const rows = reports.map((report) => ({
    project: projectName(
      relative(coverageDir, dirname(report)).split(sep).join('/')
    ),
    totals: parseLcov(readFileSync(report, 'utf8')),
  }));
  const reported = rows.filter(countsLines);
  const markdown = summaryMarkdown(reported);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) {
    appendFileSync(summary, markdown);
    console.log(summaryLine(reported));
  } else console.log(markdown);
}

if (import.meta.filename === process.argv[1]) main();
