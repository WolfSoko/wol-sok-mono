import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import { distFixture, removeDistFixtures } from './dist-fixture.mjs';
import { BuildCheckError } from './eager-sources.mjs';
import { checkImportMap } from './check-import-map.mjs';
import { unresolvedImports } from './unresolved-imports.mjs';

afterEach(() => {
  removeDistFixtures();
  mock.restoreAll();
});

/**
 * A federation build whose `main-M.js` loads `chunk-BOOT.js` (holding
 * `boot`) behind an `import()`, as a shell's main.ts does, plus `files`.
 */
function federationDist(
  boot,
  files = {},
  { imports = {}, shared = [], importMap = true } = {}
) {
  return distFixture({
    'remoteEntry.json': JSON.stringify({ name: 'shell', shared, exposes: [] }),
    ...(importMap ? { 'importmap.json': JSON.stringify({ imports }) } : {}),
    'main-M.js': 'import("./chunk-BOOT.js");',
    'chunk-BOOT.js': boot,
    ...files,
  });
}

function captureConsole() {
  return {
    log: mock.method(console, 'log', () => undefined),
    error: mock.method(console, 'error', () => undefined),
  };
}

void describe('unresolvedImports', () => {
  void it('reports a bare import no map names, with the scripts importing it', async () => {
    const dist = federationDist(
      'import("./chunk-A.js");import("./chunk-B.js");',
      {
        'chunk-A.js': 'import{default as e}from"vega-embed";',
        'chunk-B.js': 'import e from"vega-embed";export*from"vega-lite";',
      }
    );

    assert.deepEqual(
      await unresolvedImports(dist),
      new Map([
        ['vega-embed', ['chunk-A.js', 'chunk-B.js']],
        ['vega-lite', ['chunk-B.js']],
      ])
    );
  });

  void it('counts a specifier of importmap.json, of the shared list or a remote module as resolved', async () => {
    const dist = federationDist(
      'import{a}from"@angular/core";import{b}from"@wolsok/ui-kit";' +
        'import("fourier-analysis-remote/Routes");',
      { '_wolsok_ui_kit-U.js': '', '_angular_core-C.js': '' },
      {
        imports: { '@angular/core': './_angular_core-C.js' },
        shared: [
          { packageName: '@wolsok/ui-kit', outFileName: '_wolsok_ui_kit-U.js' },
        ],
      }
    );

    assert.deepEqual(
      await unresolvedImports(dist, ['fourier-analysis-remote']),
      new Map()
    );
  });

  void it('reports a bare remote name and a package that only starts like a remote', async () => {
    const dist = federationDist(
      'import"fourier-analysis-remote";import"fourier-analysis-remote-extra";'
    );

    assert.deepEqual(
      [...(await unresolvedImports(dist, ['fourier-analysis-remote'])).keys()],
      ['fourier-analysis-remote', 'fourier-analysis-remote-extra']
    );
  });

  void it('follows static and dynamic relative imports and the shared bundles', async () => {
    const dist = federationDist(
      'import"./chunk-S.js";',
      {
        'chunk-S.js': 'export const l=()=>import("./chunk-LAZY.js");',
        'chunk-LAZY.js': 'import{x}from"lazy-only";',
        '_wolsok_ui_kit-U.js': 'import{y}from"bundle-only";',
        'chunk-UNREACHED.js': 'import{z}from"never-loaded";',
      },
      {
        shared: [
          { packageName: '@wolsok/ui-kit', outFileName: '_wolsok_ui_kit-U.js' },
        ],
      }
    );

    assert.deepEqual(
      [...(await unresolvedImports(dist)).keys()],
      ['bundle-only', 'lazy-only']
    );
  });

  void it('ignores an import inside a string or a comment, and a CommonJS require', async () => {
    const dist = federationDist(
      'throw new Error(\'Is "zone.js/plugins/task-tracking" loaded? import "zone.js/plugins/task-tracking"\');' +
        '/* import "in-comment" */ typeof require<"u"&&require("gl");'
    );

    assert.deepEqual(await unresolvedImports(dist), new Map());
  });

  void it('ignores URLs and root-relative paths, but reports node: specifiers', async () => {
    const dist = federationDist(
      'import"https://example.org/x.js";import"/abs.js";import"data:text/javascript,";import"node:util";'
    );

    assert.deepEqual(
      [...(await unresolvedImports(dist)).keys()],
      ['node:util']
    );
  });

  void it('refuses a relative import of a script missing from the dist', async () => {
    const dist = federationDist('import"./chunk-GONE.js";');

    await assert.rejects(
      unresolvedImports(dist),
      new BuildCheckError(
        `chunk-BOOT.js imports chunk-GONE.js, which is missing from ${dist}.`
      )
    );
  });

  void it('refuses a dist whose scripts import nothing relative', async () => {
    const dist = federationDist('', { 'main-M.js': 'import"vega-embed";' });

    await assert.rejects(
      unresolvedImports(dist),
      new BuildCheckError(
        `No script of ${dist} imports another one by a relative path - the check would inspect only the entry scripts.`
      )
    );
  });

  void it('refuses a script esbuild cannot parse', async () => {
    const dist = federationDist('import{from"broken";');

    await assert.rejects(
      unresolvedImports(dist),
      (error) =>
        error instanceof BuildCheckError &&
        error.message.startsWith('chunk-BOOT.js could not be read as a module')
    );
  });

  void it('reads only the script itself when a computed import names a folder', async () => {
    const dist = federationDist('const l=k=>import("./"+k);', {
      'picture.png': 'not a module',
    });

    assert.deepEqual(await unresolvedImports(dist), new Map());
  });

  void it('refuses a dist without importmap.json', async () => {
    const dist = federationDist('', {}, { importMap: false });

    await assert.rejects(
      unresolvedImports(dist),
      new BuildCheckError(
        `No importmap.json in ${dist} - not a federation build.`
      )
    );
  });

  void it('refuses a dist without remoteEntry.json', async () => {
    const dist = federationDist('');
    rmSync(join(dist, 'remoteEntry.json'));

    await assert.rejects(unresolvedImports(dist), BuildCheckError);
  });

  void it('refuses a dist without index.html', async () => {
    const dist = federationDist('');
    rmSync(join(dist, 'index.html'));

    await assert.rejects(unresolvedImports(dist), BuildCheckError);
  });
});

void describe('checkImportMap', () => {
  void it('passes when every bare import resolves', async () => {
    const output = captureConsole();
    const dist = federationDist(
      'import{a}from"@angular/core";',
      { '_angular_core-C.js': '' },
      { imports: { '@angular/core': './_angular_core-C.js' } }
    );

    assert.equal(await checkImportMap(dist), 0);
    assert.match(output.log.mock.calls[0].arguments[0], /resolves/);
  });

  void it('fails naming each gap and its importers', async () => {
    const output = captureConsole();
    const dist = federationDist(
      'import("./polynomial-regression.component-P.js");',
      {
        'polynomial-regression.component-P.js': 'import e from"vega-embed";',
      }
    );

    assert.equal(await checkImportMap(dist), 1);
    const message = output.error.mock.calls[0].arguments[0];
    assert.match(message, /'vega-embed'/);
    assert.match(message, /polynomial-regression\.component-P\.js/);
  });

  void it('reads the remotes from a manifest', async () => {
    captureConsole();
    const dist = federationDist('import("fourier-analysis-remote/Routes");', {
      'manifest.json': JSON.stringify({
        'fourier-analysis-remote': 'https://fourier.example/remoteEntry.json',
      }),
    });

    assert.equal(await checkImportMap(dist, join(dist, 'manifest.json')), 0);
  });

  void it('exits 2 on a manifest it cannot read', async () => {
    const output = captureConsole();
    const dist = federationDist('', { 'manifest.json': '{ not json' });

    assert.equal(await checkImportMap(dist, join(dist, 'manifest.json')), 2);
    assert.match(output.error.mock.calls[0].arguments[0], /manifest/);
  });

  void it('exits 2 on a dist it cannot judge', async () => {
    const output = captureConsole();
    const dist = federationDist('', {}, { importMap: false });

    assert.equal(await checkImportMap(dist), 2);
    assert.match(output.error.mock.calls[0].arguments[0], /importmap\.json/);
  });

  void it('exits 2 without a dist folder', async () => {
    captureConsole();

    assert.equal(await checkImportMap(undefined), 2);
  });
});
