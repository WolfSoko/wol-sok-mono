import { describe, expect, it } from '@jest/globals';
import { runsNpmInstall } from './npm-install-command';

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
