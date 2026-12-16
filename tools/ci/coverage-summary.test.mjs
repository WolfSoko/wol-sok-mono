// Keeps the coverage table of ci-cd.yml's job summary right.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  countsLines,
  parseLcov,
  percent,
  summaryLine,
  summaryMarkdown,
  sumTotals,
} from './coverage-summary.mjs';

const ROOT = join(dirname(import.meta.filename), '../..');

const LCOV = [
  'TN:',
  'SF:src/a.ts',
  'FNF:2',
  'FNH:1',
  'LF:10',
  'LH:8',
  'BRF:4',
  'BRH:1',
  'end_of_record',
  'SF:src/b.ts',
  'FNF:0',
  'FNH:0',
  'LF:10',
  'LH:2',
  'BRF:0',
  'BRH:0',
  'end_of_record',
].join('\n');

void describe('coverage summary', () => {
  void it('sums the records of an lcov.info', () => {
    assert.deepEqual(parseLcov(LCOV), {
      lines: { found: 20, hit: 10 },
      branches: { found: 4, hit: 1 },
      functions: { found: 2, hit: 1 },
    });
  });

  void it('reads Windows line ends', () => {
    assert.deepEqual(parseLcov(LCOV.replaceAll('\n', '\r\n')), parseLcov(LCOV));
  });

  void it('weighs the total by what each project counts, not by its percentage', () => {
    const total = sumTotals([parseLcov(LCOV), parseLcov('LF:80\nLH:80\n')]);
    assert.equal(percent(total.lines), '90.0 %');
  });

  void it('shows a dash where nothing was counted', () => {
    assert.equal(percent({ found: 0, hit: 0 }), '–');
  });

  void it('writes one row per project, sorted, and a total', () => {
    const markdown = summaryMarkdown([
      { project: 'zeta', totals: parseLcov(LCOV) },
      { project: 'alpha', totals: parseLcov('LF:4\nLH:4\n') },
    ]);
    const rows = markdown.split('\n').filter((line) => line.startsWith('| '));
    assert.deepEqual(rows.slice(2), [
      '| alpha | 100.0 % | – | – |',
      '| zeta | 50.0 % | 25.0 % | 50.0 % |',
      '| **Total** | 58.3 % | 25.0 % | 50.0 % |',
    ]);
  });

  void it('leaves out a report that counts no line', () => {
    assert.equal(countsLines({ totals: parseLcov('TN:\n') }), false);
    assert.equal(countsLines({ totals: parseLcov(LCOV) }), true);
  });

  void it('names the projects and the total lines in one log line', () => {
    assert.equal(
      summaryLine([
        { project: 'a', totals: parseLcov(LCOV) },
        { project: 'b', totals: parseLcov('LF:80\nLH:80\n') },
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
