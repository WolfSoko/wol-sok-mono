// Keeps the mode of `nx affected` a choice instead of Nx's default (#3523).
//
// `nx affected -t` picks single tasks by their inputs, unless
// `affected.legacy` is true: then it runs every named target of each affected
// project, among them e2e suites the change cannot reach. The task selection
// skips a task whose inputs miss a file it depends on;
// affected-gaps.test.mjs finds those.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  ROOT,
  assertToolsTestReads,
  gitLsFiles,
  readJson,
} from './workspace-projects.mjs';

/** Overrides `affected.legacy` of nx.json wherever it is set. */
const MODE_OVERRIDE = 'NX_LEGACY_AFFECTED';
/** The files that could set it for the calls of CI. */
const CI_FILES = gitLsFiles(
  '.github/workflows/*.yml',
  '.github/actions/',
  '.nx/',
  '.env'
);

void describe('the mode of nx affected', () => {
  void it('is set to the task selection in nx.json', () => {
    assert.equal(
      readJson('nx.json').affected?.legacy,
      false,
      'nx.json needs affected.legacy: false, so the mode is no default of Nx (#3523)'
    );
  });

  void it('is overridden by no workflow and no root .env file', () => {
    const overriding = CI_FILES.filter((path) =>
      readFileSync(join(ROOT, path), 'utf8').includes(MODE_OVERRIDE)
    );
    assert.deepEqual(overriding, []);
  });

  void it('is checked again when one of these files changes', () => {
    assertToolsTestReads(['nx.json', ...CI_FILES]);
  });
});
