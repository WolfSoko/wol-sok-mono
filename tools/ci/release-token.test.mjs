// Keeps the release push on a short-lived token of the release app (#3473):
// no workflow reads a personal access token or an app's key or id, and
// release.yml's version job takes its token from the Octo STS token service
// (infra/wol-sok-infra, policy .github/chainguard/release.sts.yaml), whose
// app, wol-sok-release, is the main ruleset's bypass actor. The checkout's
// credentials push the release commit, so they are that token.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { parse } from 'yaml';

const ROOT = join(dirname(import.meta.filename), '../..');
const WORKFLOWS = join(ROOT, '.github/workflows');
const versionJob = parse(readFileSync(join(WORKFLOWS, 'release.yml'), 'utf8'))
  .jobs.version;

void describe('the release token', () => {
  void it('is no personal access token or stored app credential in any workflow', () => {
    for (const file of readdirSync(WORKFLOWS)) {
      const text = readFileSync(join(WORKFLOWS, file), 'utf8');
      for (const credential of [
        'PAT_TOKEN',
        'RELEASE_APP_PRIVATE_KEY',
        'RELEASE_APP_CLIENT_ID',
      ]) {
        assert.ok(!text.includes(credential), `${file} reads ${credential}`);
      }
    }
  });

  void it('the version job gets its push token from Octo STS', () => {
    assert.equal(versionJob.environment, 'nx-protected');
    assert.equal(versionJob.permissions['id-token'], 'write');
    const [first, checkout] = versionJob.steps;
    assert.match(first.uses, /^octo-sts\/action@[0-9a-f]{40}$/);
    assert.equal(first.with.scope, 'WolfSoko/wol-sok-mono');
    assert.equal(first.with.identity, 'release');
    assert.match(checkout.uses, /^actions\/checkout@/);
    assert.equal(
      checkout.with.token,
      `\${{ steps.${first.id}.outputs.token }}`
    );
  });

  void it('leaves the revoke to the action and signs nothing itself', () => {
    const text = JSON.stringify(versionJob.steps);
    for (const gone of [
      'google-github-actions/auth',
      'release-app-token.mjs',
      'installation/token',
    ]) {
      assert.ok(!text.includes(gone), `the version job still holds ${gone}`);
    }
  });
});
