// Keeps the release push on the release app's short-lived token (#3473): no
// workflow reads a personal access token, and the version job's checkout,
// whose credentials push the release commit, takes the app's token.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

const ROOT = join(dirname(import.meta.filename), '../..');
const WORKFLOWS = join(ROOT, '.github/workflows');

void describe('the release token', () => {
  void it('is no personal access token in any workflow', () => {
    for (const file of readdirSync(WORKFLOWS)) {
      const text = readFileSync(join(WORKFLOWS, file), 'utf8');
      assert.ok(!text.includes('PAT_TOKEN'), `${file} reads PAT_TOKEN`);
    }
  });

  void it("is the release app's, for contents only, on the version job's checkout", () => {
    const release = readFileSync(join(WORKFLOWS, 'release.yml'), 'utf8');
    const step = release.slice(
      release.indexOf('- name: Token of the release app'),
      release.indexOf("name: 'Checkout the validated commit'")
    );
    assert.match(step, /uses: actions\/create-github-app-token@[0-9a-f]{40} /);
    assert.match(step, /client-id: \$\{\{ vars\.RELEASE_APP_CLIENT_ID \}\}/);
    assert.match(
      step,
      /private-key: \$\{\{ secrets\.RELEASE_APP_PRIVATE_KEY \}\}/
    );
    assert.match(step, /permission-contents: write/);
    assert.match(
      release,
      /token: \$\{\{ steps\.app-token\.outputs\.token \}\}/
    );
  });
});
