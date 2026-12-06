import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The remotes the shell loads through Native Federation. Bacteria Wars runs
 * only on its own site since #3368: a shell page load fetches nothing from
 * the game's host.
 */
const SHELL_REMOTES = ['fourier-analysis-remote', 'shader-examples-remote'];

function remotesOf(manifest: string): string[] {
  const path = join(__dirname, 'assets', manifest);
  return Object.keys(JSON.parse(readFileSync(path, 'utf8'))).sort();
}

describe('federation manifests', () => {
  it.each(['federation.manifest.json', 'federation.manifest.prod.json'])(
    '%s lists exactly the remotes the shell loads',
    (manifest) => {
      expect(remotesOf(manifest)).toEqual(SHELL_REMOTES);
    }
  );
});
