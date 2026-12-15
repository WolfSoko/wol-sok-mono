// Applies each package's bump from the release range (#3421) in one Nx call,
// so a release keeps one commit and one tag per package.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  PLAN_DIR,
  PLAN_FILE,
  parseBumps,
  versionPlan,
} from './version-packages.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const SCRIPT = join(ROOT, 'tools', 'release', 'version-packages.mjs');

void describe('parseBumps', () => {
  void it('reads <project>:<level> arguments', () => {
    assert.deepEqual(parseBumps(['ws-thanos:patch', 'spa-cdk-stack:minor']), {
      'ws-thanos': 'patch',
      'spa-cdk-stack': 'minor',
    });
  });

  void it('refuses an unknown level, a malformed or repeated argument, or none', () => {
    assert.throws(() => parseBumps(['ws-thanos:prerelease']), /level/);
    assert.throws(() => parseBumps(['ws-thanos']), /<project>:<level>/);
    assert.throws(
      () => parseBumps(['ws-thanos:patch', 'ws-thanos:minor']),
      /twice/
    );
    assert.throws(() => parseBumps([]), /no bump/);
  });
});

void describe('versionPlan', () => {
  // Nx refuses a version plan without a message.
  void it('writes each bump into the front matter, with a message', () => {
    assert.equal(
      versionPlan({ 'ws-thanos': 'patch', 'spa-cdk-stack': 'major' }),
      [
        '---',
        'ws-thanos: patch',
        'spa-cdk-stack: major',
        '---',
        '',
        'Bumps derived from the release range by tools/ci/release-bumps.mjs.',
        '',
      ].join('\n')
    );
  });
});

void describe('version-packages on the workspace', () => {
  void it('applies each level to its package in a dry run, and removes the plan', () => {
    const output = execFileSync(
      'node',
      [SCRIPT, '--dry-run', 'ws-thanos:patch', 'spa-cdk-stack:minor'],
      {
        cwd: ROOT,
        encoding: 'utf8',
        env: { ...process.env, NX_DAEMON: 'false' },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    const version = (pkg) =>
      JSON.parse(
        execFileSync('git', ['show', `HEAD:libs/public/${pkg}/package.json`], {
          cwd: ROOT,
          encoding: 'utf8',
        })
      ).version;
    const next = (current, level) => {
      const [major, minor, patch] = current.split('.').map(Number);
      return level === 'minor'
        ? `${major}.${minor + 1}.0`
        : `${major}.${minor}.${patch + 1}`;
    };
    assert.match(
      output,
      new RegExp(`ws-thanos ${next(version('ws-thanos'), 'patch')}`)
    );
    assert.match(
      output,
      new RegExp(`spa-cdk-stack ${next(version('spa-cdk-stack'), 'minor')}`)
    );
    assert.doesNotMatch(output, /ws-loading-wave \d|nx-aws-cdk-v2 \d/);
    // The folder itself may exist before the run, as a checkout keeps it.
    assert.equal(existsSync(join(ROOT, PLAN_DIR, PLAN_FILE)), false);
  });
});
