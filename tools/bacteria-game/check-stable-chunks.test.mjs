import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  distFixture,
  emptyDistFixture,
  removeDistFixtures,
} from '../build-checks/dist-fixture.mjs';
import { checkStableChunks } from './check-stable-chunks.mjs';

afterEach(() => {
  removeDistFixtures();
  mock.restoreAll();
});

/**
 * A plain Angular build of the game as esbuild splits it: main imports the
 * vendor chunk and loads the game behind an `import()`; the game imports
 * the vendor chunk, not main. `files` replace or add scripts.
 */
function gameDist(files = {}) {
  return distFixture({
    'main-M.js':
      'import{a as b}from"./chunk-VENDOR.js";const g=()=>import("./chunk-GAME.js");',
    'chunk-VENDOR.js': 'export{x as a};',
    'chunk-GAME.js': 'import{a as b}from"./chunk-VENDOR.js";',
    ...files,
  });
}

function captureConsole() {
  return {
    log: mock.method(console, 'log', () => undefined),
    error: mock.method(console, 'error', () => undefined),
  };
}

function printed(method) {
  return method.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
}

void describe('checkStableChunks', () => {
  void it('passes when no script imports the main script', () => {
    const output = captureConsole();

    assert.equal(checkStableChunks(gameDist()), 0);

    assert.match(
      printed(output.log),
      /none of the 3 other scripts imports main-M\.js/
    );
  });

  void it('fails and names each script that imports main statically, as the chunk optimizer builds them', () => {
    const output = captureConsole();

    const code = checkStableChunks(
      gameDist({
        'chunk-GAME.js': 'import{a as b}from"./main-M.js";',
        'chunk-UI.js': 'export*from"./main-M.js";',
      })
    );

    assert.equal(code, 1);
    const error = printed(output.error);
    assert.match(error, /chunk-GAME\.js/);
    assert.match(error, /chunk-UI\.js/);
    assert.doesNotMatch(error, /chunk-VENDOR\.js/);
  });

  void it('fails when a script loads main with import()', () => {
    const output = captureConsole();

    const code = checkStableChunks(
      gameDist({ 'chunk-LAZY.js': 'const m=()=>import("./main-M.js");' })
    );

    assert.equal(code, 1);
    assert.match(printed(output.error), /chunk-LAZY\.js/);
  });

  void it('exits 2 when index.html starts no main script', () => {
    const output = captureConsole();

    const code = checkStableChunks(gameDist({ 'index.html': '<html></html>' }));

    assert.equal(code, 2);
    assert.match(printed(output.error), /No main script/);
  });

  void it('exits 2 without index.html', () => {
    const output = captureConsole();
    const dist = emptyDistFixture();
    writeFileSync(join(dist, 'main-M.js'), '');

    const code = checkStableChunks(dist);

    assert.equal(code, 2);
    assert.match(printed(output.error), /No index\.html/);
  });

  void it('exits 2 on a folder that does not exist', () => {
    const output = captureConsole();

    const code = checkStableChunks('tmp/no-such-dist-folder');

    assert.equal(code, 2);
    assert.match(printed(output.error), /No dist folder/);
  });
});
