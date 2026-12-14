import { describe, expect, it } from '@jest/globals';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { functionPredeploys } from './function-predeploy';
import { runsNpmInstall } from './npm-install-command';

/**
 * Keeps the strict install of every function deploy checked in CI (#3423):
 * an app with a target deploying a root Firebase config with an `npm install`
 * predeploy has a `check-function-install` target running that predeploy on
 * its build, and CI runs the target, unless the app is exempt below.
 */
const WORKSPACE = join(__dirname, '..', '..');
const CHECK_TARGET = 'check-function-install';
const CHECK_SCRIPT = 'tools/deploy/check-function-install.ts';
const CHECK_FILES = [
  CHECK_SCRIPT,
  'tools/deploy/function-install-check.ts',
  'tools/deploy/function-predeploy.ts',
];

/** Function deploys without the check, each with its reason. */
const EXEMPT: Record<string, string> = {
  'bacteria-wars-functions':
    "out of #3423's scope, which names only the SSR functions of rollapolla-analog and pacetrainer (decided when its spec was approved)",
};

/** A command line of `nx:run-commands`: a string or `{ command }`. */
type CommandEntry = string | { command?: string };

interface CommandOptions {
  command?: string;
  commands?: CommandEntry[];
}

interface Target extends CommandOptions {
  dependsOn?: unknown[];
  cache?: boolean;
  inputs?: unknown[];
  options?: CommandOptions;
  configurations?: Record<string, CommandOptions>;
}

function workspaceText(path: string): string {
  return readFileSync(join(WORKSPACE, path), 'utf8');
}

function targetsOf(app: string): Record<string, Target> {
  const project = JSON.parse(workspaceText(`apps/${app}/project.json`)) as {
    targets?: Record<string, Target>;
  };
  return project.targets ?? {};
}

function linesOf({ command, commands }: CommandOptions = {}): string[] {
  return [command, ...(commands ?? [])]
    .map((entry) => (typeof entry === 'string' ? entry : entry?.command))
    .filter((line): line is string => line !== undefined);
}

/** Every command line of `target`: its own, its options' and each configuration's. */
function commandsOf(target: Target | undefined): string[] {
  if (target === undefined) return [];
  return [
    target,
    target.options,
    ...Object.values(target.configurations ?? {}),
  ].flatMap(linesOf);
}

/** Whether a `firebase deploy` command deploys functions: no `--only`, or one naming them. */
function deploysFunctions(command: string): boolean {
  const only = /--only[= ](\S+)/.exec(command)?.[1];
  return (
    only === undefined ||
    only.split(',').some((part) => part.startsWith('functions'))
  );
}

/** A Firebase CLI deploy, wherever it sits in a command line. */
const FIREBASE_DEPLOY = /\bfirebase\b.*\sdeploy(\s|$)/;
/** `--config=x`, `--config x`, `-c x`, quoted or with `./`; the CLI's default is `firebase.json`. */
const CONFIG_FLAG = /(?:^|\s)(?:--config|-c)[= ]+["']?(?:\.\/)?([^\s"']+)/;
const DEFAULT_CONFIG = 'firebase.json';

/** The config a `firebase deploy` command passes. */
function configOf(command: string): string {
  return CONFIG_FLAG.exec(command)?.[1] ?? DEFAULT_CONFIG;
}

/**
 * The root Firebase config whose functions one of `app`'s targets deploys
 * and installs with npm, if any. Every target counts, not only `deploy`.
 */
function installingConfig(app: string): string | undefined {
  return Object.values(targetsOf(app))
    .flatMap(commandsOf)
    .filter((command) => FIREBASE_DEPLOY.test(command))
    .filter(deploysFunctions)
    .map(configOf)
    .find(
      (config) =>
        existsSync(join(WORKSPACE, config)) &&
        functionPredeploys(JSON.parse(workspaceText(config))).some(
          ({ commands }) => commands.some(runsNpmInstall)
        )
    );
}

const APPS = readdirSync(join(WORKSPACE, 'apps'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter((app) => existsSync(join(WORKSPACE, 'apps', app, 'project.json')));

/**
 * Every app whose deploy installs a function's packages, with its config.
 * Only `apps/` deploys: libs and tools publish or run, they deploy nothing.
 */
const FUNCTION_DEPLOYS = APPS.flatMap((app) => {
  const config = installingConfig(app);
  return config === undefined ? [] : [{ app, config }];
}).sort((a, b) => a.app.localeCompare(b.app));

const CHECKED = FUNCTION_DEPLOYS.filter(({ app }) => !(app in EXEMPT));

describe('the function install check', () => {
  it('finds the function deploys it is meant for', () => {
    expect(FUNCTION_DEPLOYS.map(({ app }) => app)).toEqual(
      expect.arrayContaining(['pacetrainer', 'rollapolla-analog'])
    );
  });

  it('exempts only apps that deploy a function with an npm install', () => {
    expect(
      Object.keys(EXEMPT).filter(
        (app) => !FUNCTION_DEPLOYS.some((deploy) => deploy.app === app)
      )
    ).toEqual([]);
  });

  it.each(CHECKED)(
    '$app runs the predeploy of $config on its build, cached on what it reads',
    ({ app, config }) => {
      const target = targetsOf(app)[CHECK_TARGET];

      expect(target).toBeDefined();
      expect(commandsOf(target)).toEqual([
        `tsx --tsconfig tools/tsconfig.tools.json ${CHECK_SCRIPT} ${config}`,
      ]);
      expect(target.dependsOn).toEqual(['build']);
      expect(target.cache).toBe(true);
      expect(target.inputs).toEqual(
        expect.arrayContaining([
          'production',
          '^production',
          `{workspaceRoot}/${config}`,
          '{workspaceRoot}/.nvmrc',
          ...CHECK_FILES.map((file) => `{workspaceRoot}/${file}`),
        ])
      );
    }
  );

  it('runs in CI among the affected targets', () => {
    const affected = /nx affected -t="([^"]+)"/.exec(
      workspaceText('.github/workflows/ci-cd.yml')
    )?.[1];

    expect(affected?.split(',')).toContain(CHECK_TARGET);
  });
});
