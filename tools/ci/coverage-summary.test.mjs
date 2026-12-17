// Keeps the coverage table of ci-cd.yml's job summary right.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  countsLines,
  percent,
  projectRootOf,
  projectTotals,
  summaryLine,
  summaryMarkdown,
  sumTotals,
} from './coverage-summary.mjs';

const ROOT = join(dirname(import.meta.filename), '../..');

/** The project root the reports of a spec belong to. */
const PROJECT = 'apps/fn';

/**
 * The records of one source file in an `lcov.info`, as Jest and Vitest write
 * them: the first `linesHit` of `lines` lines hit, and so on.
 */
function lcovFile(
  file,
  {
    lines = 0,
    linesHit = 0,
    branches = 0,
    branchesHit = 0,
    functions = 0,
    functionsHit = 0,
  } = {}
) {
  const records = [`SF:${file}`];
  for (let i = 0; i < functions; i++) records.push(`FN:${i + 1},f${i}`);
  for (let i = 0; i < functions; i++) {
    records.push(`FNDA:${i < functionsHit ? 1 : 0},f${i}`);
  }
  records.push(`FNF:${functions}`, `FNH:${functionsHit}`);
  for (let i = 0; i < branches; i++) {
    records.push(`BRDA:1,0,${i},${i < branchesHit ? 1 : '-'}`);
  }
  records.push(`BRF:${branches}`, `BRH:${branchesHit}`);
  for (let i = 0; i < lines; i++) {
    records.push(`DA:${i + 1},${i < linesHit ? 3 : 0}`);
  }
  records.push(`LF:${lines}`, `LH:${linesHit}`, 'end_of_record');
  return records.join('\n');
}

const LCOV = [
  'TN:',
  lcovFile('src/a.ts', {
    lines: 10,
    linesHit: 8,
    branches: 4,
    branchesHit: 1,
    functions: 2,
    functionsHit: 1,
  }),
  lcovFile('src/b.ts', { lines: 10, linesHit: 2 }),
].join('\n');

/** A report of one file with every one of its `lines` lines hit. */
const ALL_HIT = (lines) => lcovFile('src/c.ts', { lines, linesHit: lines });

void describe('coverage summary', () => {
  void it('counts the records of an lcov.info', () => {
    assert.deepEqual(projectTotals([LCOV], PROJECT), {
      lines: { found: 20, hit: 10 },
      branches: { found: 4, hit: 1 },
      functions: { found: 2, hit: 1 },
    });
  });

  void it('reads Windows line ends', () => {
    assert.deepEqual(
      projectTotals([LCOV.replaceAll('\n', '\r\n')], PROJECT),
      projectTotals([LCOV], PROJECT)
    );
  });

  void it('merges the reports of one project line by line', () => {
    const unit = lcovFile('src/a.ts', {
      lines: 4,
      linesHit: 1,
      branches: 2,
      branchesHit: 0,
      functions: 2,
      functionsHit: 1,
    });
    const emulator = lcovFile('src/a.ts', {
      lines: 4,
      linesHit: 3,
      branches: 2,
      branchesHit: 1,
      functions: 2,
      functionsHit: 1,
    });
    assert.deepEqual(projectTotals([unit, emulator], PROJECT), {
      lines: { found: 4, hit: 3 },
      branches: { found: 2, hit: 1 },
      functions: { found: 2, hit: 1 },
    });
  });

  void it('counts a line hit by only one report once, as covered', () => {
    const unit = 'SF:src/a.ts\nDA:1,0\nDA:2,5\nend_of_record';
    const emulator = 'SF:src/a.ts\nDA:1,2\nDA:2,0\nend_of_record';
    assert.deepEqual(projectTotals([unit, emulator], PROJECT).lines, {
      found: 2,
      hit: 2,
    });
  });

  void it('adds the files only one report counts', () => {
    const unit = lcovFile('src/a.ts', { lines: 2, linesHit: 2 });
    const emulator = lcovFile('src/b.ts', { lines: 2, linesHit: 0 });
    assert.deepEqual(projectTotals([unit, emulator], PROJECT).lines, {
      found: 4,
      hit: 2,
    });
  });

  void it('takes a file the same whether Jest ran in the project or the workspace', () => {
    const unit = 'SF:src/a.ts\nDA:1,1\nDA:2,0\nend_of_record';
    const emulator = 'SF:apps/fn/src/a.ts\nDA:1,0\nDA:2,4\nend_of_record';
    assert.deepEqual(projectTotals([unit, emulator], PROJECT).lines, {
      found: 2,
      hit: 2,
    });
  });

  void it('reads a function record with an end line, as lcov 2 writes it', () => {
    const report = 'SF:src/a.ts\nFN:1,4,f\nFNDA:1,f\nend_of_record';
    assert.deepEqual(projectTotals([report], PROJECT).functions, {
      found: 1,
      hit: 1,
    });
  });

  void it('tells apart two functions of one name in a file', () => {
    // Istanbul names a method by its key: two classes, two `constructor`s.
    const report = [
      'SF:src/a.ts',
      'FN:2,constructor',
      'FN:9,constructor',
      'FNDA:1,constructor',
      'FNDA:0,constructor',
      'end_of_record',
    ].join('\n');
    assert.deepEqual(projectTotals([report], PROJECT).functions, {
      found: 2,
      hit: 1,
    });
  });

  void it('merges two functions of one name by where they start', () => {
    const unit = 'SF:src/a.ts\nFN:2,get\nFN:9,get\nFNDA:1,get\nFNDA:0,get';
    const emulator = 'SF:src/a.ts\nFN:2,get\nFN:9,get\nFNDA:0,get\nFNDA:4,get';
    assert.deepEqual(projectTotals([unit, emulator], PROJECT).functions, {
      found: 2,
      hit: 2,
    });
  });

  void it('names a report by the nearest project root along its folder', () => {
    const isProject = (root) => root === 'apps/fn';
    assert.equal(projectRootOf('apps/fn', isProject), 'apps/fn');
    assert.equal(projectRootOf('emulator/apps/fn', isProject), 'apps/fn');
    assert.equal(projectRootOf('apps/other', isProject), 'apps/other');
  });

  void it('weighs the total by what each project counts, not by its percentage', () => {
    const total = sumTotals([
      projectTotals([LCOV], PROJECT),
      projectTotals([ALL_HIT(80)], PROJECT),
    ]);
    assert.equal(percent(total.lines), '90.0 %');
  });

  void it('shows a dash where nothing was counted', () => {
    assert.equal(percent({ found: 0, hit: 0 }), '–');
  });

  void it('writes one row per project, sorted, and a total', () => {
    const markdown = summaryMarkdown([
      { project: 'zeta', totals: projectTotals([LCOV], PROJECT) },
      { project: 'alpha', totals: projectTotals([ALL_HIT(4)], PROJECT) },
    ]);
    const rows = markdown.split('\n').filter((line) => line.startsWith('| '));
    assert.deepEqual(rows.slice(2), [
      '| alpha | 100.0 % | – | – |',
      '| zeta | 50.0 % | 25.0 % | 50.0 % |',
      '| **Total** | 58.3 % | 25.0 % | 50.0 % |',
    ]);
  });

  void it('leaves out a report that counts no line', () => {
    assert.equal(
      countsLines({ totals: projectTotals(['TN:\n'], PROJECT) }),
      false
    );
    assert.equal(countsLines({ totals: projectTotals([LCOV], PROJECT) }), true);
  });

  void it('names the projects and the total lines in one log line', () => {
    assert.equal(
      summaryLine([
        { project: 'a', totals: projectTotals([LCOV], PROJECT) },
        { project: 'b', totals: projectTotals([ALL_HIT(80)], PROJECT) },
      ]),
      'Test coverage: 2 projects, lines 90.0 %'
    );
    assert.equal(summaryLine([]), 'Test coverage: no report in this run');
  });

  void it('says when the run has no report', () => {
    assert.match(summaryMarkdown([]), /No coverage report in this run/);
  });

  void it('runs in ci-cd.yml after the checks, also when they failed', () => {
    const workflow = readFileSync(
      join(ROOT, '.github/workflows/ci-cd.yml'),
      'utf8'
    );
    const start = workflow.indexOf('- name: Test coverage summary');
    assert.ok(start >= 0, 'ci-cd.yml has no step "Test coverage summary"');
    const step = workflow.slice(start, workflow.indexOf('- name:', start + 1));
    assert.match(step, /if: always\(\)/);
    assert.match(step, /node tools\/ci\/coverage-summary\.mjs/);
  });
});
