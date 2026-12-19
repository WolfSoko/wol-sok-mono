import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import {
  distFixture,
  removeDistFixtures,
} from '../build-checks/dist-fixture.mjs';
import {
  checkLightLegalPages,
  GAME_COMPONENT,
  LEGAL_PAGES,
} from './check-light-legal-pages.mjs';

const [PRIVACY, IMPRESSUM] = LEGAL_PAGES.map((page) => `../../../${page}`);
const GAME = `../../../${GAME_COMPONENT}`;
const FIRESTORE = 'node_modules/@firebase/firestore/src/api/database.ts';
const AUTH = 'node_modules/@firebase/auth/src/core/errors.ts';

afterEach(() => {
  removeDistFixtures();
  mock.restoreAll();
});

/**
 * A plain Angular build of the game: main loads the two legal pages and the
 * game behind `import()`s, and both pages import a small shared chunk
 * statically. `files` and `sources` replace or add entries.
 */
function gameDist(files = {}, sources = {}) {
  return distFixture(
    {
      'main-M.js':
        'const p=()=>import("./chunk-PRIVACY.js"),i=()=>import("./chunk-IMPRESSUM.js"),g=()=>import("./chunk-GAME.js");',
      'chunk-PRIVACY.js': 'import"./chunk-SHARED.js";import"./main-M.js";',
      'chunk-IMPRESSUM.js': 'import"./chunk-SHARED.js";',
      'chunk-SHARED.js': '',
      'chunk-GAME.js': 'import"./chunk-FIREBASE.js";',
      'chunk-FIREBASE.js': '',
      ...files,
    },
    {
      'chunk-PRIVACY.js': [PRIVACY],
      'chunk-IMPRESSUM.js': [IMPRESSUM],
      'chunk-GAME.js': [GAME],
      'chunk-FIREBASE.js': [FIRESTORE, AUTH],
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

void describe('checkLightLegalPages', () => {
  void it('passes when the game and Firebase stay behind dynamic imports, listing what each page loads', async () => {
    const output = captureConsole();

    assert.equal(await checkLightLegalPages(gameDist()), 0);

    const log = printed(output.log);
    assert.match(log, /chunk-PRIVACY\.js/);
    assert.match(log, /chunk-IMPRESSUM\.js/);
    assert.match(log, /chunk-SHARED\.js/);
    assert.doesNotMatch(log, /chunk-GAME\.js|chunk-FIREBASE\.js/);
  });

  void it('fails when a legal page imports the game statically', async () => {
    const output = captureConsole();
    const dist = gameDist({
      'chunk-SHARED.js': 'import"./chunk-GAME.js";',
    });

    assert.equal(await checkLightLegalPages(dist), 1);

    const error = printed(output.error);
    assert.match(error, /chunk-GAME\.js: .*bacteria-game\.component\.ts/);
    assert.match(error, /chunk-FIREBASE\.js: .*@firebase\/firestore/);
  });

  void it('fails when Firestore or Auth alone reach a legal page', async () => {
    const output = captureConsole();
    const dist = gameDist({
      'chunk-IMPRESSUM.js': 'import"./chunk-FIREBASE.js";',
    });

    assert.equal(await checkLightLegalPages(dist), 1);

    const error = printed(output.error);
    assert.match(error, /@firebase\/firestore/);
    assert.match(error, /@firebase\/auth/);
    assert.doesNotMatch(error, /bacteria-game\.component/);
  });

  void it('exits 2 when a legal page is in no chunk, so a renamed page cannot pass unseen', async () => {
    const output = captureConsole();
    const dist = gameDist({}, { 'chunk-IMPRESSUM.js': [] });

    assert.equal(await checkLightLegalPages(dist), 2);

    assert.match(printed(output.error), /impressum\.component\.ts/);
  });

  void it('exits 2 when a script has no source map', async () => {
    captureConsole();
    const dist = gameDist({}, { 'chunk-SHARED.js': null });

    assert.equal(await checkLightLegalPages(dist), 2);
  });

  void it('exits 2 for a missing dist folder', async () => {
    captureConsole();

    assert.equal(await checkLightLegalPages('/no/such/dist'), 2);
  });
});
