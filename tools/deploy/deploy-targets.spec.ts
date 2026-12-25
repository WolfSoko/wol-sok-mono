import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORKSPACE = join(__dirname, '..', '..');

function workspaceJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(WORKSPACE, path), 'utf8')) as T;
}

interface DeployTarget {
  options: { command?: string; commands?: string[]; parallel?: boolean };
}

/** The app of every root `firebase.<app>.json` that deploys Hosting. */
const HOSTING_APPS = readdirSync(WORKSPACE)
  .map((file) => /^firebase\.(.+)\.json$/.exec(file)?.[1])
  .filter((app): app is string => app !== undefined)
  .filter(
    (app) =>
      workspaceJson<{ hosting?: unknown }>(`firebase.${app}.json`).hosting !==
      undefined
  )
  .sort();

/** The public domain visitors load each Hosting app from. */
const PUBLIC_URLS: Record<string, string> = {
  'bacteria-game-remote': 'https://bacteria-wars.wolsok.de/',
  pacetrainer: 'https://pacetrainer.wolsok.de/',
  'rollapolla-analog': 'https://rollapolla.com/',
};

/**
 * The one-retry helper every Firebase CLI call and the Android deploy script
 * run through; `RETRY_HELPER` in tools/ci/deploy-inputs.test.mjs names it too.
 */
const RETRIED =
  'tsx --tsconfig tools/tsconfig.tools.json tools/deploy/retry-once.ts';

/** Escapes `text` for use as a literal in a regular expression. */
function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('this spec', () => {
  // The files this spec and function-install-targets.spec.ts read belong to
  // the apps and the root project, so only these inputs make tools-deploy
  // affected when a deploy target, a Firebase config or CI's list of affected
  // targets changes (#3107, #3423). That holds because Nx's legacy
  // affected mode, which nx.json sets (#3523), marks a project affected through
  // its `{workspaceRoot}` inputs, as measured on Nx 24.1; `...` keeps the
  // target defaults' inputs.
  it('reruns when an app project.json, a root Firebase config or the CI workflow changes', () => {
    const { targets } = workspaceJson<{
      targets: Record<string, { inputs?: unknown[] }>;
    }>('tools/deploy/project.json');

    // exact, so no negation or narrower entry can slip in after the globs
    expect(targets['test'].inputs).toEqual([
      '...',
      '{workspaceRoot}/apps/*/project.json',
      '{workspaceRoot}/firebase.*.json',
      '{workspaceRoot}/.github/workflows/ci-cd.yml',
    ]);
  });
});

describe('the Hosting deploys', () => {
  it('know the public domain of every Hosting config', () => {
    expect(HOSTING_APPS).toEqual(Object.keys(PUBLIC_URLS).sort());
  });

  it.each(HOSTING_APPS)(
    '%s deploys, then checks its domain serves the built index.html (#3073)',
    (app) => {
      const { targets } = workspaceJson<{
        targets: Record<string, DeployTarget>;
      }>(`apps/${app}/project.json`);
      const { commands, parallel } = targets['deploy'].options;

      expect(parallel).toBe(false);
      expect(commands?.at(-2)).toMatch(
        new RegExp(
          `^${literal(`${RETRIED} firebase --config=firebase.${app}.json --project=${app} deploy`)} `
        )
      );
      // a prompt in CI would hang the deploy and its retry
      expect(commands?.at(-2)).toMatch(/ --non-interactive$/);
      expect(commands?.at(-1)).toBe(
        `tsx --tsconfig tools/tsconfig.tools.json tools/deploy/check-live-index.ts firebase.${app}.json ${PUBLIC_URLS[app]}`
      );
    }
  );

  // a single transient error of Google's API must not fail the release, so
  // the deploy calls the CLI itself through the helper (#3034): a nested
  // `nx run <app>:firebase` in the same release failed every functions deploy
  it.each(HOSTING_APPS)('%s runs no nested Nx task', (app) => {
    const { targets } = workspaceJson<{
      targets: Record<string, DeployTarget>;
    }>(`apps/${app}/project.json`);
    const { command, commands } = targets['deploy'].options;

    for (const line of [command, ...(commands ?? [])]) {
      expect(line ?? '').not.toMatch(/\bnx\b/);
    }
  });
});

describe('the Android deploy', () => {
  // a single transient error of Google Play must not fail the release (#3363);
  // the script is made to run again, so the helper reruns it whole
  it('runs its deploy script, and nothing else, through the one-retry helper', () => {
    const { targets } = workspaceJson<{
      targets: Record<string, DeployTarget>;
    }>('apps/bacteria-wars-android/project.json');
    const { command, commands } = targets['deploy'].options;

    expect(commands).toBeUndefined();
    expect(command).toBe(
      `${RETRIED} tsx --tsconfig tools/tsconfig.tools.json ./tools/bacteria-game/deploy-android.ts`
    );
  });
});
