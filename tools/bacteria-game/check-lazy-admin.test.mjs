import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import {
  distFixture,
  removeDistFixtures,
} from '../build-checks/dist-fixture.mjs';
import { checkLazyAdmin, MAIN_SOURCE } from './check-lazy-admin.mjs';

const ADMIN = '../../../libs/features/lazy/bacteria-wars-admin/src/index.ts';
const MAIN = `../../../${MAIN_SOURCE}`;

afterEach(() => {
  removeDistFixtures();
  mock.restoreAll();
});

/**
 * A plain Angular build of the game: main imports a chunk statically and
 * loads the admin route behind an `import()`. `files` and `sources` replace
 * or add entries.
 */
function gameDist(files = {}, sources = {}) {
  return distFixture(
    {
      'main-M.js':
        'import"./chunk-CORE.js";const a=()=>import("./chunk-ADMIN.js");',
      'chunk-CORE.js': '',
      'chunk-ADMIN.js': '',
      ...files,
    },
    {
      'main-M.js': [MAIN],
      'chunk-ADMIN.js': [ADMIN],
      ...sources,
    }
  );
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

void describe('checkLazyAdmin', () => {
  void it('passes when the admin stays behind a dynamic import, listing every script it inspected', async () => {
    const output = captureConsole();

    assert.equal(await checkLazyAdmin(gameDist()), 0);

    const log = printed(output.log);
    for (const script of ['chunk-CORE.js', 'main-M.js', 'polyfills-P.js']) {
      assert.match(log, new RegExp(`\\n  ${script.replaceAll('.', '\\.')}`));
    }
    assert.doesNotMatch(log, /chunk-ADMIN\.js/);
  });

  void it('fails when the main script holds the admin', async () => {
    const output = captureConsole();

    const code = await checkLazyAdmin(
      gameDist({}, { 'main-M.js': [MAIN, ADMIN] })
    );

    assert.equal(code, 1);
    assert.match(printed(output.error), /main-M\.js: .*bacteria-wars-admin/);
  });

  void it('fails when a chunk the main script imports statically holds the admin', async () => {
    const output = captureConsole();

    const code = await checkLazyAdmin(
      gameDist({}, { 'chunk-CORE.js': [ADMIN] })
    );

    assert.equal(code, 1);
    assert.match(printed(output.error), /chunk-CORE\.js: /);
  });

  void it('exits 2 when no inspected script holds main.ts, since it would inspect the wrong set', async () => {
    const output = captureConsole();

    const code = await checkLazyAdmin(gameDist({}, { 'main-M.js': [] }));

    assert.equal(code, 2);
    assert.match(printed(output.error), /main\.ts/);
  });

  void it('exits 2 when a script has no source map', async () => {
    const output = captureConsole();

    const code = await checkLazyAdmin(gameDist({}, { 'chunk-CORE.js': null }));

    assert.equal(code, 2);
    assert.match(printed(output.error), /No source map for chunk-CORE\.js/);
  });

  void it('exits 2 on a path that is a file, not a folder', async () => {
    const output = captureConsole();

    const code = await checkLazyAdmin(
      'tools/bacteria-game/check-lazy-admin.mjs'
    );

    assert.equal(code, 2);
    assert.match(printed(output.error), /No dist folder/);
  });

  void it('exits 2 on a folder that does not exist', async () => {
    const output = captureConsole();

    const code = await checkLazyAdmin('tmp/no-such-dist-folder');

    assert.equal(code, 2);
    assert.match(printed(output.error), /No dist folder/);
  });
});
