import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { functionPredeploys, runsNpmInstall } from './function-predeploy';

const WORKSPACE = join(__dirname, '..', '..');

function workspaceConfig(file: string): unknown {
  return JSON.parse(readFileSync(join(WORKSPACE, file), 'utf8'));
}

describe('functionPredeploys', () => {
  it('reads the predeploy of a single functions entry', () => {
    expect(
      functionPredeploys({
        functions: { source: 'dist/server', predeploy: ['a', 'b'] },
      })
    ).toEqual([{ source: 'dist/server', commands: ['a', 'b'] }]);
  });

  it('reads every entry of a functions list, in order', () => {
    expect(
      functionPredeploys({
        functions: [
          { source: 'one', predeploy: ['x'] },
          { source: 'two', predeploy: ['y', 'z'] },
        ],
      })
    ).toEqual([
      { source: 'one', commands: ['x'] },
      { source: 'two', commands: ['y', 'z'] },
    ]);
  });

  it('skips entries without a predeploy and configs without functions', () => {
    expect(
      functionPredeploys({
        functions: [{ source: 'one' }, { source: 'two', predeploy: [] }],
      })
    ).toEqual([]);
    expect(functionPredeploys({ hosting: [] })).toEqual([]);
  });

  it('takes a single predeploy string as one command', () => {
    expect(
      functionPredeploys({ functions: { source: 's', predeploy: 'npm ci' } })
    ).toEqual([{ source: 's', commands: ['npm ci'] }]);
  });

  it('refuses an entry with a predeploy but no source', () => {
    expect(() =>
      functionPredeploys({ functions: { predeploy: ['npm ci'] } })
    ).toThrow(/source/);
  });

  it.each([
    [
      'firebase.rollapolla-analog.json',
      'dist/apps/rollapolla-analog/analog/server',
    ],
    ['firebase.pacetrainer.json', 'dist/apps/pacetrainer/analog/server'],
  ])('keeps the commands of %s verbatim', (file, source) => {
    expect(functionPredeploys(workspaceConfig(file))).toEqual([
      {
        source,
        commands: [
          'rm -rf $RESOURCE_DIR/node_modules',
          'npm --prefix $RESOURCE_DIR install --omit dev --legacy-peer-deps=false',
        ],
      },
    ]);
  });
});

describe('runsNpmInstall', () => {
  it.each([
    'npm --prefix $RESOURCE_DIR install --omit dev --legacy-peer-deps=false',
    'npm --prefix "$RESOURCE_DIR" install --omit dev',
    'npm install',
    'npm ci',
    'npm --prefix $RESOURCE_DIR i --omit dev --legacy-peer-deps=false',
    'npm add left-pad',
    'npm -C "$RESOURCE_DIR" install',
    'npm --prefix=$RESOURCE_DIR install',
    'cd "$RESOURCE_DIR" && npm install',
    'FOO=1 npm install',
  ])('counts %s', (command) => {
    expect(runsNpmInstall(command)).toBe(true);
  });

  it.each([
    'rm -rf $RESOURCE_DIR/node_modules',
    'npm run build',
    'npm run ci',
    'npm --prefix $RESOURCE_DIR run install',
    'echo install',
    'pnpm install',
  ])('does not count %s', (command) => {
    expect(runsNpmInstall(command)).toBe(false);
  });
});
