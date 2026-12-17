import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const read = (path: string) =>
  JSON.parse(readFileSync(join(__dirname, path), 'utf8')) as {
    engines?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

/** A runtime as the Firebase CLI the deploy runs lists it. */
interface CliRuntime {
  status: 'experimental' | 'beta' | 'GA' | 'deprecated' | 'decommissioned';
}

/**
 * The runtimes of the Firebase CLI the workspace deploys with - an
 * internal module of firebase-tools, without types: a CLI update that
 * moves it fails here, never in the deploy.
 */
const { RUNTIMES } = createRequire(__filename)(
  'firebase-tools/lib/deploy/functions/runtimes/supported/types'
) as { RUNTIMES: Record<string, CliRuntime> };

describe('the deployed runtime', () => {
  // Firebase deploys the whole codebase on the runtime of `engines.node`.
  // Every function is 2nd gen (`main.spec.ts`), so any runtime the CLI
  // calls GA will do: no longer only nodejs22, 1st gen's last (#3286,
  // #3303). A Renovate bump to a runtime still in beta fails here.
  it('is a Node runtime the Firebase CLI deploys as GA', () => {
    const engine = read('../package.json').engines?.['node'];
    expect([engine, RUNTIMES[`nodejs${engine}`]?.status]).toEqual([
      engine,
      'GA',
    ]);
  });

  it('is no longer nodejs22, which Google deprecates on 2027-04-30', () => {
    expect(read('../package.json').engines?.['node']).not.toBe('22');
  });
});

describe('the deployed package.json', () => {
  // Cloud Build installs these for the deploy (`npm install --omit dev`):
  // the bundle takes them as they are in the workspace, and nothing else.
  it('names the Firebase packages and Sentry at the versions the workspace builds with', () => {
    const own = read('../package.json').dependencies ?? {};
    const root = read('../../../package.json');
    const workspace = { ...root.dependencies, ...root.devDependencies };
    expect(Object.keys(own).sort()).toEqual([
      '@sentry/node',
      'firebase-admin',
      'firebase-functions',
    ]);
    for (const [name, version] of Object.entries(own)) {
      expect(`${name}@${version}`).toBe(`${name}@${workspace[name]}`);
    }
  });
});

describe('the predeploy install', () => {
  // Firebase runs it inside `npx nx`, which hands the workspace's `.npmrc`
  // (`legacy-peer-deps=true`) on as `npm_config_legacy_peer_deps`. The lock
  // file would then lack required peers, and Cloud Build's plain `npm ci`
  // refuses such a lock, so the install turns the setting off itself.
  it('writes a lock file with the peers that npm ci in Cloud Build expects', () => {
    const { functions } = JSON.parse(
      readFileSync(
        join(__dirname, '../../../firebase.bacteria-game-remote.json'),
        'utf8'
      )
    ) as { functions: { codebase: string; predeploy: string[] }[] };
    const bacteria = functions.find(({ codebase }) => codebase === 'bacteria');
    expect(bacteria?.predeploy).toEqual([
      'npm --prefix "$RESOURCE_DIR" install --omit dev --legacy-peer-deps=false',
    ]);
  });
});
