import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import { distFixture, removeDistFixtures } from './dist-fixture.mjs';
import { BuildCheckError } from './eager-sources.mjs';
import { checkImportMap } from './check-import-map.mjs';
import { missingExports, unresolvedImports } from './unresolved-imports.mjs';

afterEach(() => {
  removeDistFixtures();
  mock.restoreAll();
});

/**
 * A federation build named `name` whose `main-M.js` loads `chunk-BOOT.js`
 * (holding `boot`) behind an `import()`, as a shell's or a remote's main.ts
 * does, plus `files`.
 */
function federationDist(
  boot,
  files = {},
  {
    imports = {},
    shared = [],
    importMap = true,
    name = 'shell',
    exposes = [],
  } = {}
) {
  return distFixture({
    'remoteEntry.json': JSON.stringify({ name, shared, exposes }),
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

  void it("follows a remote's exposed modules, which its own pages may never load", async () => {
    const dist = federationDist(
      'import("./chunk-PAGE.js");',
      {
        'chunk-PAGE.js': '',
        'Routes-R.js': 'import("./chunk-EXPOSED.js");',
        'chunk-EXPOSED.js': 'import{b}from"@angular/animations/browser";',
      },
      {
        name: 'shader-examples-remote',
        exposes: [{ key: './Routes', outFileName: 'Routes-R.js' }],
      }
    );

    assert.deepEqual(
      await unresolvedImports(dist),
      new Map([['@angular/animations/browser', ['chunk-EXPOSED.js']]])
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

void describe('missingExports', () => {
  /** A build whose chunk imports `code`'s names from `pkg`, shared as `bundle`. */
  function sharedDist(code, bundle) {
    return federationDist(
      'import("./chunk-LAZY.js");',
      { 'chunk-LAZY.js': code, '_pkg-X.js': bundle },
      { imports: { pkg: './_pkg-X.js' } }
    );
  }

  void it('reports a named import the shared bundle does not export, with its importers', async () => {
    // a CommonJS/UMD `main` bundled by Native Federation exports only default
    const dist = sharedDist(
      'import{instantiateStreaming as i,demangle}from"pkg";i(demangle);',
      'var l={};export{l as default};'
    );

    assert.deepEqual(
      await missingExports(dist),
      new Map([
        ['pkg { demangle }', ['chunk-LAZY.js']],
        ['pkg { instantiateStreaming }', ['chunk-LAZY.js']],
      ])
    );
  });

  void it('passes names the bundle exports, a default import of a default and a namespace import', async () => {
    const dist = sharedDist(
      'import d,{a as b}from"pkg";import*as n from"pkg";d(b,n);',
      'const a=1,l={};export{a,l as default};'
    );

    assert.deepEqual(await missingExports(dist), new Map());
  });

  void it('passes a bundle that re-exports everything of another module', async () => {
    const dist = sharedDist(
      'import{anything}from"pkg";anything();',
      'export*from"@nf-internal/chunk-C";'
    );

    assert.deepEqual(await missingExports(dist), new Map());
  });

  void it('judges a bundle re-exporting everything of another shared bundle by that bundle', async () => {
    const dist = federationDist(
      'import("./chunk-LAZY.js");',
      {
        'chunk-LAZY.js': 'import{here,gone}from"pkg";here(gone);',
        '_pkg-X.js': 'export*from"@nf-internal/chunk-C";',
        'chunk-C.js': 'export const here=1;',
      },
      {
        imports: {
          pkg: './_pkg-X.js',
          '@nf-internal/chunk-C': './chunk-C.js',
        },
      }
    );

    assert.deepEqual(
      await missingExports(dist),
      new Map([['pkg { gone }', ['chunk-LAZY.js']]])
    );
  });

  void it('passes a dynamic import, which names nothing esbuild can check', async () => {
    const dist = sharedDist(
      'import("pkg").then(m=>m.missing);',
      'export default 1;'
    );

    assert.deepEqual(await missingExports(dist), new Map());
  });

  void it('also checks the shared bundles importing each other', async () => {
    const dist = federationDist(
      'import"./chunk-S.js";',
      {
        'chunk-S.js': '',
        '_pkg-X.js': 'export default 1;',
        '_user-U.js': 'import{gone}from"pkg";gone();',
      },
      { imports: { pkg: './_pkg-X.js', user: './_user-U.js' } }
    );

    assert.deepEqual(
      await missingExports(dist),
      new Map([['pkg { gone }', ['_user-U.js']]])
    );
  });

  void it('reports a name a chunk re-exports from a shared bundle that lacks it', async () => {
    const dist = sharedDist('export{x}from"pkg";', 'export default 1;');

    assert.deepEqual(
      await missingExports(dist),
      new Map([['pkg { x }', ['chunk-LAZY.js']]])
    );
  });

  void it('refuses a script with a parse error beside a missing export', async () => {
    const dist = sharedDist('import{x}from"pkg";x(;', 'export default 1;');

    await assert.rejects(
      missingExports(dist),
      (error) =>
        error instanceof BuildCheckError &&
        error.message.startsWith('chunk-LAZY.js could not be read as a module')
    );
  });

  void it('refuses a shared bundle esbuild cannot parse', async () => {
    const dist = sharedDist('import{a}from"pkg";a();', 'export{');

    await assert.rejects(
      missingExports(dist),
      (error) =>
        error instanceof BuildCheckError &&
        /could not be read as a module/.test(error.message)
    );
  });
});

void describe('checkImportMap', () => {
  void it('passes when every bare import resolves', async () => {
    const output = captureConsole();
    const dist = federationDist(
      'import{a}from"@angular/core";',
      { '_angular_core-C.js': 'export const a=1;' },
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

  void it('fails naming each missing export and its importers', async () => {
    const output = captureConsole();
    const dist = federationDist(
      'import("./wasm-test.component-W.js");',
      {
        'wasm-test.component-W.js':
          'import{instantiateStreaming}from"@assemblyscript/loader";',
        '_assemblyscript_loader-L.js': 'var l={};export{l as default};',
      },
      {
        imports: {
          '@assemblyscript/loader': './_assemblyscript_loader-L.js',
        },
      }
    );

    assert.equal(await checkImportMap(dist), 1);
    const message = output.error.mock.calls[0].arguments[0];
    assert.match(message, /lack these imported names/);
    assert.match(
      message,
      /'@assemblyscript\/loader \{ instantiateStreaming \}', imported by wasm-test\.component-W\.js/
    );
  });

  void it('reports both gaps of one build', async () => {
    const output = captureConsole();
    const dist = federationDist(
      'import("./chunk-A.js");',
      {
        'chunk-A.js': 'import e from"vega-embed";import{x}from"pkg";',
        '_pkg-X.js': 'export default 1;',
      },
      { imports: { pkg: './_pkg-X.js' } }
    );

    assert.equal(await checkImportMap(dist), 1);
    const messages = output.error.mock.calls.map((call) => call.arguments[0]);
    assert.equal(messages.length, 2);
    assert.match(messages[0], /'vega-embed'/);
    assert.match(messages[1], /'pkg \{ x \}'/);
  });

  void it("fails a remote's build without a manifest on a secondary its map lacks (#3287)", async () => {
    const output = captureConsole();
    const dist = federationDist(
      'import{a}from"@angular/animations";import{b}from"@angular/animations/browser";',
      { '_angular_animations-A.js': 'export const a=1;' },
      {
        name: 'shader-examples-remote',
        imports: { '@angular/animations': './_angular_animations-A.js' },
      }
    );

    assert.equal(await checkImportMap(dist), 1);
    const message = output.error.mock.calls[0].arguments[0];
    assert.match(message, /'@angular\/animations\/browser'/);
    assert.doesNotMatch(message, /'@angular\/animations'/);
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
