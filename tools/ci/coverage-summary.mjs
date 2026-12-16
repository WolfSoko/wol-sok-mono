// The test coverage of a CI run as a table in the job summary: one row per
// project whose tests ran (or came from the cache) in the run, from the
// `lcov.info` Jest and Vitest write to `coverage/<project root>/`, and a total.
// A project's reports in other folders (`coverage/emulator/<project root>/`,
// the emulator specs' run) merge into its row line by line.
//
//   node tools/ci/coverage-summary.mjs [--coverage-dir=coverage]
//
// Prints the table, and appends it to $GITHUB_STEP_SUMMARY where set. Finds no
// report: says so and exits 0, as a run may test nothing.
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

const ROOT = join(dirname(import.meta.filename), '../..');

/** What the table counts. */
const MEASURES = ['lines', 'branches', 'functions'];

/**
 * The totals of a project's `lcov.info` reports, `{ lines: { found, hit },
 * ... }`, merged line by line: a line, branch or function a report counts is
 * found once, and hit when any report hit it. Summing each report's `LF`/`LH`
 * would count a line twice. A source path is taken relative to `projectRoot`:
 * Jest writes it relative to the folder it ran in, the project's (`nx test`)
 * or the workspace's (`test-emulator`).
 */
export function projectTotals(reports, projectRoot) {
  const files = new Map();
  for (const report of reports) readRecords(report, files, projectRoot);
  const totals = emptyTotals();
  for (const file of files.values()) {
    for (const key of MEASURES) {
      totals[key].found += file[key].size;
      totals[key].hit += [...file[key].values()].filter(Boolean).length;
    }
  }
  return totals;
}

/**
 * Adds the `DA`, `BRDA`, `FN` and `FNDA` records of `report` to `files`:
 * per source file, whether each line, branch and function was hit.
 */
function readRecords(report, files, projectRoot) {
  const prefix = `${projectRoot}/`;
  let file;
  // Per name, the keys of the file's functions whose `FNDA` is still to come.
  let unhitFunctions;
  for (const line of report.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    const tag = line.slice(0, colon);
    const value = line.slice(colon + 1);
    if (tag === 'SF') {
      const source = value.startsWith(prefix)
        ? value.slice(prefix.length)
        : value;
      file = files.get(source) ?? emptyFile();
      files.set(source, file);
      unhitFunctions = new Map();
    } else if (!file) {
      continue;
    } else if (tag === 'DA') {
      const [lineNumber, hits] = value.split(',');
      markHit(file.lines, lineNumber, hits);
    } else if (tag === 'BRDA') {
      const [lineNumber, block, branch, taken] = value.split(',');
      markHit(file.branches, `${lineNumber},${block},${branch}`, taken);
    } else if (tag === 'FN') {
      // `FN:<line>,<name>`, or `FN:<line>,<end line>,<name>` from lcov 2.
      // Istanbul names a method by its key, so two classes' `constructor`s
      // share a name: the line it starts on tells them apart.
      const name = value.slice(value.lastIndexOf(',') + 1);
      const key = `${value.slice(0, value.indexOf(','))},${name}`;
      unhitFunctions.set(name, [...(unhitFunctions.get(name) ?? []), key]);
      markHit(file.functions, key, '0');
    } else if (tag === 'FNDA') {
      // `FNDA:<hits>,<name>`, in the order of the `FN` records.
      const comma = value.indexOf(',');
      const name = value.slice(comma + 1);
      const key = unhitFunctions.get(name)?.shift() ?? name;
      markHit(file.functions, key, value.slice(0, comma));
    }
  }
}

/** Records `key` in `hits`, hit when it was before or `count` is above 0. */
function markHit(hits, key, count) {
  // A branch never taken is `-`, which is no number.
  hits.set(key, (hits.get(key) ?? false) || Number(count) > 0);
}

function emptyFile() {
  return Object.fromEntries(MEASURES.map((key) => [key, new Map()]));
}

/**
 * The project root a report in `reportDir` (relative to the coverage folder)
 * belongs to: the folder itself or, taking leading folders off one by one,
 * the first that `isProjectRoot` accepts; else the folder.
 */
export function projectRootOf(reportDir, isProjectRoot) {
  const parts = reportDir.split('/');
  for (let start = 0; start < parts.length; start++) {
    const root = parts.slice(start).join('/');
    if (isProjectRoot(root)) return root;
  }
  return reportDir;
}

/** `totals` summed over `all`. */
export function sumTotals(all) {
  const sum = emptyTotals();
  for (const totals of all) {
    for (const key of MEASURES) {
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
    `| ${name} | ${MEASURES.map((key) => percent(totals[key])).join(' | ')} |`;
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
  return Object.fromEntries(MEASURES.map((key) => [key, { found: 0, hit: 0 }]));
}

/** The project whose root is `root`, by its `project.json`, else the root. */
function projectName(root) {
  const file = projectJson(root);
  if (!existsSync(file)) return root;
  return JSON.parse(readFileSync(file, 'utf8')).name ?? root;
}

function projectJson(root) {
  return join(ROOT, root, 'project.json');
}

/** The `lcov.info` files below `coverageDir`, grouped by project root. */
function reportsByProjectRoot(coverageDir) {
  const byRoot = new Map();
  if (!existsSync(coverageDir)) return byRoot;
  const reports = readdirSync(coverageDir, { recursive: true })
    .filter((file) => file.split(sep).at(-1) === 'lcov.info')
    .map((file) => join(coverageDir, file));
  for (const report of reports) {
    const reportDir = relative(coverageDir, dirname(report))
      .split(sep)
      .join('/');
    const root = projectRootOf(reportDir, (candidate) =>
      existsSync(projectJson(candidate))
    );
    byRoot.set(root, [...(byRoot.get(root) ?? []), report]);
  }
  return byRoot;
}

function main() {
  const { values } = parseArgs({
    options: { 'coverage-dir': { type: 'string', default: 'coverage' } },
  });
  const coverageDir = join(ROOT, values['coverage-dir']);
  const rows = [...reportsByProjectRoot(coverageDir)].map(
    ([root, reports]) => ({
      project: projectName(root),
      totals: projectTotals(
        reports.map((report) => readFileSync(report, 'utf8')),
        root
      ),
    })
  );
  const reported = rows.filter(countsLines);
  const markdown = summaryMarkdown(reported);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) {
    appendFileSync(summary, markdown);
    // The table in the log too: the job summary is not in the API.
    console.log(summaryLine(reported));
  }
  console.log(markdown);
}

if (import.meta.filename === process.argv[1]) main();
