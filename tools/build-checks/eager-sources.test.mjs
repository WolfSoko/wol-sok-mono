import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  distFixture,
  emptyDistFixture,
  removeDistFixtures,
} from './dist-fixture.mjs';
import {
  assertDistFolder,
  BuildCheckError,
  eagerScripts,
  leakedSources,
  mainScript,
  moduleGraph,
} from './eager-sources.mjs';

afterEach(removeDistFixtures);

const SHARED = {
  'remoteEntry.json': JSON.stringify({
    name: 'shell',
    shared: [{ packageName: '@wolsok/lib', outFileName: '_wolsok_lib-L.js' }],
    exposes: [],
  }),
  'importmap.json': JSON.stringify({
    imports: { '@angular/core': '_angular_core.C.js' },
  }),
};

void describe('eagerScripts', () => {
  void it('starts at the local scripts index.html loads and follows static imports and re-exports', async () => {
    const dist = distFixture({
      'main-M.js': 'import{a}from"./chunk-A.js";import"./chunk-B.js";',
      'chunk-A.js': 'export*from"./chunk-C.js";',
      'chunk-B.js': '',
      'chunk-C.js': '',
    });

    assert.deepEqual(await eagerScripts(dist), [
      'chunk-A.js',
      'chunk-B.js',
      'chunk-C.js',
      'main-M.js',
      'polyfills-P.js',
    ]);
  });

  void it('leaves dynamic imports lazy', async () => {
    const dist = distFixture({
      'main-M.js': 'import"./chunk-A.js";',
      'chunk-A.js': 'const r=()=>import("./chunk-LAZY.js");',
      'chunk-LAZY.js': '',
    });

    assert.ok(!(await eagerScripts(dist)).includes('chunk-LAZY.js'));
  });

  void it('adds the extra entries', async () => {
    const dist = distFixture({
      'main-M.js': '',
      'Routes-R.js': 'import"./chunk-A.js";',
      'chunk-A.js': '',
    });

    const scripts = await eagerScripts(dist, { extraEntries: ['Routes-R.js'] });

    assert.ok(scripts.includes('Routes-R.js'));
    assert.ok(scripts.includes('chunk-A.js'));
  });

  void it("crosses main's async boundary only when asked", async () => {
    const dist = distFixture({
      'main-M.js': 'init().then(()=>import("./chunk-BOOT.js"));',
      'chunk-BOOT.js':
        'import"./chunk-APP.js";const r=()=>import("./chunk-LAZY.js");',
      'chunk-APP.js': '',
      'chunk-LAZY.js': '',
    });

    assert.ok(!(await eagerScripts(dist)).includes('chunk-BOOT.js'));
    const crossed = await eagerScripts(dist, { crossMainBoundary: true });
    assert.ok(crossed.includes('chunk-BOOT.js'));
    assert.ok(crossed.includes('chunk-APP.js'));
    assert.ok(!crossed.includes('chunk-LAZY.js'));
  });

  void it('follows shared bundles through remoteEntry.json and importmap.json only when asked', async () => {
    const dist = distFixture({
      ...SHARED,
      'main-M.js':
        'import{L}from"@wolsok/lib";import{C}from"@angular/core";import"@unknown/pkg";',
      '_wolsok_lib-L.js': 'import{x}from"@nf-internal/chunk-N";',
      '_angular_core.C.js': '',
    });

    assert.ok(!(await eagerScripts(dist)).includes('_wolsok_lib-L.js'));
    const followed = await eagerScripts(dist, { followShared: true });
    assert.ok(followed.includes('_wolsok_lib-L.js'));
    assert.ok(followed.includes('_angular_core.C.js'));
  });

  void it('refuses a dist folder without index.html or main script', async () => {
    const empty = emptyDistFixture();
    await assert.rejects(eagerScripts(empty), BuildCheckError);

    const noMain = distFixture({
      'index.html': '<script src="polyfills-P.js" type="module"></script>',
    });
    await assert.rejects(
      eagerScripts(noMain),
      new BuildCheckError(`No main script found in ${noMain}/index.html`)
    );
  });

  void it('refuses to follow shared bundles without remoteEntry.json', async () => {
    const dist = distFixture({ 'main-M.js': '' });

    await assert.rejects(
      eagerScripts(dist, { followShared: true }),
      BuildCheckError
    );
  });
});

void describe('eagerScripts on import-looking strings (#3391)', () => {
  void it('counts no import inside a string literal or a comment', async () => {
    const dist = distFixture({
      ...SHARED,
      'main-M.js':
        'const hint=\'Add import "./chunk-X.js" to the polyfills\',' +
        'other=\'a; import"@wolsok/lib"\';' +
        '/* import"./chunk-Y.js" */console.log(hint,other);',
      '_wolsok_lib-L.js': '',
      'chunk-X.js': '',
      'chunk-Y.js': '',
    });

    assert.deepEqual(await eagerScripts(dist, { followShared: true }), [
      'main-M.js',
      'polyfills-P.js',
    ]);
  });

  void it('follows an import of a unicode-escaped name, as minified @angular/fire bundles write them', async () => {
    const dist = distFixture({
      ...SHARED,
      'main-M.js': 'import{\\u0275zoneWrap as o}from"@wolsok/lib";o();',
      '_wolsok_lib-L.js': 'export const \\u0275zoneWrap=1;',
    });

    assert.ok(
      (await eagerScripts(dist, { followShared: true })).includes(
        '_wolsok_lib-L.js'
      )
    );
  });

  void it('reads no script a string names that is missing from the dist', async () => {
    const dist = distFixture({
      'main-M.js':
        'const t=\'Write export * from "./chunk-GONE.js"\';console.log(t);',
    });

    assert.deepEqual(await eagerScripts(dist), ['main-M.js', 'polyfills-P.js']);
  });
});

void describe('moduleGraph', () => {
  void it('records static, re-exported and dynamic imports with the script each resolves to', async () => {
    const dist = distFixture({
      'main-M.js':
        'import{a}from"./chunk-A.js";export*from"./sub/chunk-B.js";' +
        'import{c}from"@angular/core";const l=()=>import("./chunk-L.js");',
      'chunk-A.js': 'export const a=1;',
      'sub/chunk-B.js': 'import"../chunk-A.js";export const b=1;',
      'chunk-L.js': '',
    });

    const graph = await moduleGraph(dist, ['main-M.js']);

    assert.deepEqual(graph.importsOf('main-M.js'), [
      { specifier: './chunk-A.js', dynamic: false, script: 'chunk-A.js' },
      {
        specifier: './sub/chunk-B.js',
        dynamic: false,
        script: 'sub/chunk-B.js',
      },
      { specifier: '@angular/core', dynamic: false, script: undefined },
      { specifier: './chunk-L.js', dynamic: true, script: 'chunk-L.js' },
    ]);
    assert.deepEqual(graph.relativeImports('sub/chunk-B.js'), ['chunk-A.js']);
    assert.deepEqual(graph.scripts, [
      'chunk-A.js',
      'chunk-L.js',
      'main-M.js',
      'sub/chunk-B.js',
    ]);
  });

  void it('lists the relative static imports before the dynamic ones, without bare specifiers', async () => {
    const dist = distFixture({
      'main-M.js':
        'const r=()=>import("./chunk-D.js");import"./chunk-A.js";' +
        'export{a as b}from"./chunk-C.js";/*!x*/import"@angular/core";import("firebase/app");',
      'chunk-A.js': '',
      'chunk-C.js': 'export const a=1;',
      'chunk-D.js': '',
    });

    const graph = await moduleGraph(dist, ['main-M.js']);

    assert.deepEqual(graph.relativeImports('main-M.js'), [
      'chunk-A.js',
      'chunk-C.js',
      'chunk-D.js',
    ]);
  });

  void it('loads the shared bundles a bare specifier maps to, and leaves the rest external', async () => {
    const dist = distFixture({
      'main-M.js': 'import{L}from"@wolsok/lib";import"@unknown/pkg";',
      '_wolsok_lib-L.js': 'import"./chunk-N.js";export const L=1;',
      'chunk-N.js': '',
    });

    const graph = await moduleGraph(dist, ['main-M.js'], {
      shared: new Map([['@wolsok/lib', './_wolsok_lib-L.js']]),
    });

    assert.deepEqual(graph.scripts, [
      '_wolsok_lib-L.js',
      'chunk-N.js',
      'main-M.js',
    ]);
    assert.deepEqual(
      graph.importsOf('main-M.js').map(({ script }) => script),
      ['_wolsok_lib-L.js', undefined]
    );
  });

  void it('names nothing for a computed import', async () => {
    const dist = distFixture({
      'main-M.js': 'const l=k=>import("./"+k);',
      'picture.png': 'not a module',
    });

    const graph = await moduleGraph(dist, ['main-M.js']);

    assert.deepEqual(graph.importsOf('main-M.js'), []);
    assert.deepEqual(graph.scripts, ['main-M.js']);
  });

  void it('follows no CommonJS require and reads no JSON module as code', async () => {
    const dist = distFixture({
      'main-M.js':
        'const r=require("./chunk-R.js");import d from"./data.json"with{type:"json"};r(d);',
      'chunk-R.js': 'import"./chunk-GONE.js";',
      'data.json': '{"a":1}',
    });

    const graph = await moduleGraph(dist, ['main-M.js']);

    assert.deepEqual(graph.scripts, ['data.json', 'main-M.js']);
    assert.deepEqual(graph.relativeImports('main-M.js'), ['data.json']);
  });

  void it('records a name a script imports from a script that lacks it', async () => {
    const dist = distFixture({
      'main-M.js': 'import{gone,here}from"@wolsok/lib";gone(here);',
      '_wolsok_lib-L.js': 'export const here=1;',
    });

    const graph = await moduleGraph(dist, ['main-M.js'], {
      shared: new Map([['@wolsok/lib', '_wolsok_lib-L.js']]),
    });

    assert.deepEqual(graph.missingNamesOf('main-M.js'), [
      { specifier: '@wolsok/lib', name: 'gone' },
    ]);
  });

  void it('refuses an entry or an import missing from the dist, naming the importer', async () => {
    const dist = distFixture({ 'main-M.js': 'import"./chunk-GONE.js";' });

    await assert.rejects(
      moduleGraph(dist, ['chunk-NONE.js']),
      new BuildCheckError(`chunk-NONE.js is missing from ${dist}.`)
    );
    await assert.rejects(
      moduleGraph(dist, ['main-M.js']),
      new BuildCheckError(
        `main-M.js imports chunk-GONE.js, which is missing from ${dist}.`
      )
    );
  });

  void it('refuses a script esbuild cannot parse', async () => {
    const dist = distFixture({
      'main-M.js': 'import"./chunk-A.js";',
      'chunk-A.js': 'import{from"broken";',
    });

    await assert.rejects(
      moduleGraph(dist, ['main-M.js']),
      (error) =>
        error instanceof BuildCheckError &&
        error.message.startsWith('chunk-A.js could not be read as a module')
    );
  });
});

void describe('ModuleGraph.reachedStatically', () => {
  void it('starts at the given scripts and follows static imports only', async () => {
    const dist = distFixture({
      'main-M.js': 'import"./chunk-A.js";',
      'chunk-A.js': '',
      'chunk-B.js': 'import"./chunk-C.js";import("./chunk-D.js");',
      'chunk-C.js': '',
      'chunk-D.js': '',
    });

    const graph = await moduleGraph(dist, ['main-M.js', 'chunk-B.js']);

    assert.deepEqual(graph.reachedStatically(['chunk-B.js']), [
      'chunk-B.js',
      'chunk-C.js',
    ]);
  });
});

void describe('leakedSources', () => {
  const isSecret = (source) => source.includes('libs/secret/');

  void it('names each script and the forbidden source it holds', async () => {
    const dist = distFixture(
      { 'main-M.js': '', 'chunk-A.js': '' },
      {
        'main-M.js': ['apps/shell/src/main.ts'],
        'chunk-A.js': ['../../../libs/secret/a.ts', 'apps/shell/src/b.ts'],
      }
    );

    assert.deepEqual(
      leakedSources(dist, ['main-M.js', 'chunk-A.js'], isSecret),
      ['chunk-A.js: ../../../libs/secret/a.ts']
    );
  });

  void it('refuses a script without source map', async () => {
    const dist = distFixture({ 'main-M.js': '' }, { 'main-M.js': null });

    assert.throws(
      () => leakedSources(dist, ['main-M.js'], isSecret),
      new BuildCheckError(
        'No source map for main-M.js - build with source maps.'
      )
    );
  });
});

void describe('assertDistFolder', () => {
  void it('accepts a folder', async () => {
    assert.doesNotThrow(() => assertDistFolder(emptyDistFixture()));
  });

  void it('refuses a file and a missing path', async () => {
    for (const path of [
      'tools/build-checks/eager-sources.mjs',
      'tmp/no-such-dist-folder',
    ]) {
      assert.throws(() => assertDistFolder(path), BuildCheckError);
    }
  });
});

void describe('mainScript', () => {
  void it('names the main script index.html starts', async () => {
    assert.equal(mainScript(distFixture({ 'main-M.js': '' })), 'main-M.js');
  });
});
