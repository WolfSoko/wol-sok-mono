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
function gameDist(files = {}, sources = {}) {
  return distFixture(
    {
      'main-M.js':
        'import{a as b}from"./chunk-VENDOR.js";const g=()=>import("./chunk-GAME.js");',
      'chunk-VENDOR.js': 'const x=1;export{x as a};',
      'chunk-GAME.js': 'import{a as b}from"./chunk-VENDOR.js";',
      ...files,
    },
    sources
  );
}

const ENGINE = '../../libs/features/bacteria-engine/src/lib/';
const FIREBASE = '../../node_modules/@firebase/firestore/dist/index.esm.js';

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
  void it('passes when no script imports the main script', async () => {
    const output = captureConsole();

    assert.equal(await checkStableChunks(gameDist()), 0);

    assert.match(
      printed(output.log),
      /none of the 3 other scripts imports main-M\.js/
    );
  });

  void it('fails and names each script that imports main statically, as the chunk optimizer builds them', async () => {
    const output = captureConsole();

    const code = await checkStableChunks(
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

  void it('fails when a script loads main with import()', async () => {
    const output = captureConsole();

    const code = await checkStableChunks(
      gameDist({ 'chunk-LAZY.js': 'const m=()=>import("./main-M.js");' })
    );

    assert.equal(code, 1);
    assert.match(printed(output.error), /chunk-LAZY\.js/);
  });

  void it('passes when the start holds only the engine files of its narrow entries', async () => {
    const output = captureConsole();

    const code = await checkStableChunks(
      gameDist(
        {},
        {
          'chunk-VENDOR.js': [
            `${ENGINE}site/legal-links.ts`,
            `${ENGINE}i18n/en/levels.ts`,
            `${ENGINE}i18n/engine-texts.ts`,
            `${ENGINE}state/is-object.ts`,
          ],
          'chunk-GAME.js': [`${ENGINE}state/levels/levels.ts`],
        }
      )
    );

    assert.equal(code, 0);
    assert.match(
      printed(output.log),
      /no engine code beyond its narrow entries/
    );
  });

  void it('fails and names the start script that holds other engine code', async () => {
    const output = captureConsole();

    const code = await checkStableChunks(
      gameDist(
        {},
        {
          'chunk-VENDOR.js': [
            `${ENGINE}state/levels/levels.ts`,
            `${ENGINE}state/geometry.ts`,
          ],
        }
      )
    );

    assert.equal(code, 1);
    assert.match(
      printed(output.error),
      /chunk-VENDOR\.js: .*state\/levels\/levels\.ts and 1 more/
    );
  });

  void it('fails when a script with the Firebase SDK imports engine code, even through another chunk', async () => {
    const output = captureConsole();

    const code = await checkStableChunks(
      gameDist(
        {
          'chunk-FIREBASE.js': 'import{c}from"./chunk-CLOUD.js";',
          'chunk-CLOUD.js':
            'import{a}from"./chunk-ENGINE.js";const c=a;export{c};',
          'chunk-ENGINE.js': 'const a=1;export{a};',
        },
        {
          'chunk-FIREBASE.js': [FIREBASE],
          'chunk-ENGINE.js': [`${ENGINE}state/cloud/boards.ts`],
        }
      )
    );

    assert.equal(code, 1);
    assert.match(
      printed(output.error),
      /chunk-FIREBASE\.js -> chunk-ENGINE\.js: .*state\/cloud\/boards\.ts/
    );
  });

  void it('passes when the scripts with the Firebase SDK import no engine code', async () => {
    const output = captureConsole();

    const code = await checkStableChunks(
      gameDist(
        {
          'chunk-FIREBASE.js': 'import{a}from"./chunk-VENDOR.js";',
          'chunk-ENGINE.js': 'const a=1;export{a};',
        },
        {
          'chunk-FIREBASE.js': [FIREBASE],
          'chunk-ENGINE.js': [`${ENGINE}state/cloud/boards.ts`],
        }
      )
    );

    assert.equal(code, 0);
    assert.match(
      printed(output.log),
      /None of the 1 scripts with the Firebase SDK imports engine code/
    );
  });

  void it('exits 2 when index.html starts no main script', async () => {
    const output = captureConsole();

    const code = await checkStableChunks(
      gameDist({ 'index.html': '<html></html>' })
    );

    assert.equal(code, 2);
    assert.match(printed(output.error), /No main script/);
  });

  void it('exits 2 without index.html', async () => {
    const output = captureConsole();
    const dist = emptyDistFixture();
    writeFileSync(join(dist, 'main-M.js'), '');

    const code = await checkStableChunks(dist);

    assert.equal(code, 2);
    assert.match(printed(output.error), /No index\.html/);
  });

  void it('exits 2 on a folder that does not exist', async () => {
    const output = captureConsole();

    const code = await checkStableChunks('tmp/no-such-dist-folder');

    assert.equal(code, 2);
    assert.match(printed(output.error), /No dist folder/);
  });
});
