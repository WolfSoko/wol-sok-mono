// Keeps Renovate's npm below 12 (#3494). The workspace pins no npm, so
// Renovate installs the newest one for its lockfile updates. npm 12 refuses a
// plain registry tarball of a package with bundleDependencies (aws-cdk-lib)
// in `npm install --package-lock-only` with EALLOWREMOTE (npm/cli#9800), and
// the lockfile is written by npm 11 locally and in CI anyway. Lift the pin
// together with the workspace's move to an npm that has the bug fixed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

const ROOT = join(dirname(import.meta.filename), '../..');
const RENOVATE_CONFIG = join(ROOT, '.github/renovate.json');
const NPM_BELOW_LOCKFILE_BUG = '<12';

void describe('Renovate config', () => {
  void it('pins npm below 12 for lockfile updates', () => {
    const config = JSON.parse(readFileSync(RENOVATE_CONFIG, 'utf8'));
    assert.equal(
      config.constraints?.npm,
      NPM_BELOW_LOCKFILE_BUG,
      'constraints.npm must keep Renovate off npm 12 (npm/cli#9800, #3494)'
    );
  });
});
