// Keeps the workspace on two TypeScript versions at once (#3459): every
// `tsc` a target runs is TypeScript 7, while Angular, Nx, ts-jest and our own
// specs load the compiler API, which TypeScript 7 no longer has, from the
// `typescript` alias of 6.0. @typescript/typescript6 brings `typescript@6` along
// as @typescript/old, which has a `tsc` bin too. npm links bins in path order
// and the first one wins, so node_modules/.bin/tsc is TypeScript 7 only as
// long as the name of its alias sorts first. Otherwise the type checks would go
// back to TypeScript 6 unnoticed: they would still pass, only slower.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { readJson, ROOT } from './workspace-projects.mjs';

const NATIVE_PACKAGE = '@typescript/native';
const TSC = join(ROOT, 'node_modules/.bin/tsc');

const require = createRequire(import.meta.url);

void describe('the two TypeScript versions', () => {
  void it(`runs the tsc of ${NATIVE_PACKAGE}, TypeScript 7, in every target`, () => {
    const { version } = readJson(`node_modules/${NATIVE_PACKAGE}/package.json`);
    assert.match(version, /^7\./);
    assert.equal(
      execFileSync(TSC, ['--version'], { encoding: 'utf8' }).trim(),
      `Version ${version}`,
      `node_modules/.bin/tsc must be the one of ${NATIVE_PACKAGE}`
    );
  });

  void it('gives the tools the compiler API of TypeScript 6.0', () => {
    const typescript = require('typescript');
    assert.match(typescript.version, /^6\.0\./);
    assert.equal(typeof typescript.createProgram, 'function');
  });
});
