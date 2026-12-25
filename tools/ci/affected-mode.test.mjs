// Keeps the mode of `nx affected` a choice instead of Nx's default (#3523).
//
// From Nx 24, `nx affected -t` picks single tasks by their inputs unless
// `affected.legacy` is set. CI stays in the legacy mode, which runs every
// target of an affected project, until the second step of #3523 has measured
// what the task selection would skip: some guards rely on the legacy mode
// (`assertToolsTestReads` in workspace-projects.mjs, `tools-deploy:test`).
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
  void it('is set to legacy in nx.json', () => {
    assert.equal(
      readJson('nx.json').affected?.legacy,
      true,
      'nx.json needs affected.legacy: true, or CI skips tasks some guards rely on (#3523)'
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
