// What a build loads at start, and which sources it holds.
//
// `moduleGraph` parses a dist's scripts with esbuild, in one build over all
// entries (#3391): a parser sees an import-looking text inside a string or a
// comment of minified code as what it is, which a regex did not. The graph
// follows relative imports and the bare specifiers the build maps to shared
// bundles, and records what each reached script imports; the checks walk
// it. `eagerScripts` is the walk from the local scripts `index.html` loads
// (and any extra entry) along static imports and re-exports: `import(...)`
// is what stays lazy. `leakedSources` reads each script's source map, which
// names the inputs of the chunk - a marker string would not survive
// minification.
//
// Used by every check of a built dist: the lazy-start checks
// tools/bacteria-game/check-lazy-admin.mjs (a plain build) and
// tools/angular-examples/check-lazy-shaders.mjs (a federation build), the
// game's tools/bacteria-game/check-stable-chunks.mjs and
// check-light-legal-pages.mjs, and unresolved-imports.mjs, which judges the
// bare imports of a federation build.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { build } from 'esbuild';

/** A dist folder the check cannot judge: the CLI exits with code 2. */
export class BuildCheckError extends Error {}

const LOCAL_SCRIPT_SRC = /<script[^>]*\ssrc="([^"]+\.js)"/g;
const EXTERNAL_URL = /^[a-z]+:\/\//i;
const MAIN_SCRIPT = /^main-[\w-]+\.js$/;
const RELATIVE = /^\.\.?\//;
const SCRIPT_FILE = /\.[cm]?js$/;
const ES_IMPORT_KINDS = new Set(['import-statement', 'dynamic-import']);
/** The esbuild namespace the dist's scripts are loaded in. */
const DIST_SCRIPT = 'dist-script';
const NO_MATCHING_EXPORT = new RegExp(
  `^No matching export in "${DIST_SCRIPT}:(.+)" for import "(.+)"$`
);

/**
 * The scripts loaded at start, sorted.
 *
 * - `extraEntries`: more scripts loaded at start, relative to `dist`.
 * - `followShared`: follow bare specifiers to the shared bundles the build
 *   maps them to (`remoteEntry.json`'s `shared`, `importmap.json`'s
 *   `imports`), as Native Federation's import map does at runtime.
 * - `crossMainBoundary`: count the dynamic imports of `main-*.js` itself as
 *   loaded at start, since a federation app's `main.ts` only starts
 *   federation and then loads `./bootstrap` behind an `import()`.
 */
export async function eagerScripts(
  dist,
  { extraEntries = [], followShared = false, crossMainBoundary = false } = {}
) {
  const entries = [...indexScripts(dist), ...extraEntries];
  const shared = followShared ? sharedBundles(dist) : new Map();
  const graph = await moduleGraph(dist, entries, { shared });
  return graph.reachedStatically(entries, { followShared, crossMainBoundary });
}

/**
 * The module graph of `dist` from `entries` (paths relative to `dist`):
 * every script reached through relative imports, and through the bare
 * specifiers `shared` maps to a shared bundle's file, whatever their kind.
 * Throws a `BuildCheckError` for a script missing from `dist` or one
 * esbuild cannot parse.
 */
export async function moduleGraph(dist, entries, { shared = new Map() } = {}) {
  const scripts = [...new Set(entries.map(distPath))];
  for (const script of scripts) {
    if (!existsSync(join(dist, script))) {
      throw new BuildCheckError(`${script} is missing from ${dist}.`);
    }
  }
  const modules = new Map();
  const missing = [];
  const scriptOf = (path) => relative(resolve(dist), path).split(sep).join('/');
  const collect = {
    name: 'module-graph',
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ kind, path, importer }) => {
        if (kind === 'entry-point') {
          return { path, namespace: DIST_SCRIPT };
        }
        if (!ES_IMPORT_KINDS.has(kind)) {
          // a CommonJS `require` is no ES import: never followed
          return { path, external: true };
        }
        const from = scriptOf(importer);
        const target = targetOf(from, path, shared);
        modules.get(from).imports.push({
          specifier: path,
          dynamic: kind === 'dynamic-import',
          script: target,
        });
        if (target === undefined) {
          return { path, external: true };
        }
        if (!existsSync(join(dist, target))) {
          missing.push(
            `${from} imports ${target}, which is missing from ${dist}.`
          );
          return { path, external: true };
        }
        return { path: resolve(dist, target), namespace: DIST_SCRIPT };
      });
      builder.onLoad({ filter: /.*/, namespace: DIST_SCRIPT }, ({ path }) => {
        modules.set(scriptOf(path), { imports: [], missingNames: [] });
        return {
          contents: readFileSync(path, 'utf8'),
          // a JSON or CSS module script is no code to follow
          loader: SCRIPT_FILE.test(path) ? 'js' : 'empty',
          // a computed `import("./" + k)` becomes a glob that esbuild loads
          // itself in the `file` namespace, bypassing onResolve; without a
          // folder it would search the working directory
          resolveDir: dirname(path),
        };
      });
      builder.onLoad({ filter: /.*/, namespace: 'file' }, () => ({
        contents: '',
        loader: 'empty',
      }));
    },
  };
  try {
    await build({
      entryPoints: scripts.map((script) => resolve(dist, script)),
      bundle: true,
      // no `splitting`: with it, esbuild reports a name as missing from an
      // entry that re-exports `*` from an external module (a shared bundle's
      // `export * from "@nf-internal/…"`); `outdir` only because several
      // entries need one, nothing is written
      outdir: resolve(dist, '.module-graph'),
      write: false,
      format: 'esm',
      platform: 'neutral',
      logLevel: 'silent',
      plugins: [collect],
    });
  } catch (error) {
    if (!Array.isArray(error.errors)) {
      throw error;
    }
    recordMissingNames(modules, error.errors, scriptOf);
  }
  if (missing.length > 0) {
    throw new BuildCheckError(missing.sort((a, b) => a.localeCompare(b))[0]);
  }
  return new ModuleGraph(modules);
}

/** What each script of a dist imports, from `moduleGraph`. */
export class ModuleGraph {
  #modules;

  constructor(modules) {
    this.#modules = modules;
  }

  /** Every script of the graph, sorted. */
  get scripts() {
    return [...this.#modules.keys()].sort((a, b) => a.localeCompare(b));
  }

  /**
   * The ES imports of `script` in source order, as `{ specifier, dynamic,
   * script }`: `script` is the dist file it resolves to, undefined for an
   * external one.
   */
  importsOf(script) {
    return this.#module(script).imports;
  }

  /**
   * The names `script` imports, by a static import or re-export, from a
   * script that does not export them, as `{ specifier, name }`.
   */
  missingNamesOf(script) {
    return this.#module(script).missingNames;
  }

  /**
   * The local scripts `script` imports, re-exports or loads with `import()`
   * by a relative specifier: the static ones first, then the dynamic ones.
   */
  relativeImports(script) {
    const local = this.importsOf(script).filter(({ specifier }) =>
      RELATIVE.test(specifier)
    );
    return [
      ...local.filter(({ dynamic }) => !dynamic),
      ...local.filter(({ dynamic }) => dynamic),
    ].map((imported) => imported.script);
  }

  /**
   * `entries` and every script they import statically, sorted; the options
   * as for `eagerScripts`. A walk with `followShared` needs a graph built
   * with the shared bundles.
   */
  reachedStatically(
    entries,
    { followShared = false, crossMainBoundary = false } = {}
  ) {
    const follows = (from, { specifier, dynamic, script }) =>
      script !== undefined &&
      (RELATIVE.test(specifier)
        ? !dynamic || (crossMainBoundary && MAIN_SCRIPT.test(from))
        : followShared && !dynamic);
    const reached = new Set();
    const queue = entries.map(distPath);
    while (queue.length > 0) {
      const script = queue.pop();
      if (reached.has(script)) {
        continue;
      }
      reached.add(script);
      for (const imported of this.importsOf(script)) {
        if (follows(script, imported)) {
          queue.push(imported.script);
        }
      }
    }
    return [...reached].sort((a, b) => a.localeCompare(b));
  }

  #module(script) {
    const module = this.#modules.get(script);
    if (module === undefined) {
      throw new Error(`${script} is not in the module graph.`);
    }
    return module;
  }
}

/** The dist file `specifier` names from `from`, or undefined if external. */
function targetOf(from, specifier, shared) {
  if (RELATIVE.test(specifier)) {
    return posix.join(posix.dirname(from), specifier);
  }
  const bundle = shared.get(specifier);
  return bundle === undefined ? undefined : distPath(bundle);
}

/**
 * Records each esbuild "No matching export" error on its importer, with the
 * specifier it imported the script by; any other error throws.
 */
function recordMissingNames(modules, errors, scriptOf) {
  for (const { text, location, pluginName, detail } of errors) {
    if (pluginName === 'module-graph') {
      // a bug of the graph's own plugin, not a script it cannot judge
      throw detail instanceof Error ? detail : new Error(text);
    }
    const importer = location?.file?.startsWith(`${DIST_SCRIPT}:`)
      ? scriptOf(location.file.slice(DIST_SCRIPT.length + 1))
      : undefined;
    const match = NO_MATCHING_EXPORT.exec(text ?? '');
    const target = match === null ? undefined : scriptOf(match[1]);
    const candidates = (modules.get(importer)?.imports ?? []).filter(
      ({ script, dynamic }) => script === target && !dynamic
    );
    // a bundle imported by name and by path counts by its name
    const imported =
      candidates.find(({ specifier }) => !RELATIVE.test(specifier)) ??
      candidates[0];
    if (imported === undefined) {
      throw new BuildCheckError(
        `${importer ?? 'A script'} could not be read as a module (${text}).`
      );
    }
    modules.get(importer).missingNames.push({
      specifier: imported.specifier,
      name: match[2],
    });
  }
}

/** `script: source` for every source of `scripts` that `isForbidden` names. */
export function leakedSources(dist, scripts, isForbidden) {
  const leaks = [];
  for (const file of scripts) {
    const map = join(dist, `${file}.map`);
    if (!existsSync(map)) {
      throw new BuildCheckError(
        `No source map for ${file} - build with source maps.`
      );
    }
    const { sources = [] } = JSON.parse(readFileSync(map, 'utf8'));
    for (const source of sources.filter(isForbidden)) {
      leaks.push(`${file}: ${source}`);
    }
  }
  return leaks;
}

/** Throws a `BuildCheckError` unless `dist` is a folder. */
export function assertDistFolder(dist) {
  if (!existsSync(dist) || !statSync(dist).isDirectory()) {
    throw new BuildCheckError(`No dist folder ${dist}`);
  }
}

/** The `main-*.js` script `index.html` starts, relative to `dist`. */
export function mainScript(dist) {
  return indexScripts(dist).find((file) => MAIN_SCRIPT.test(file));
}

/** The local scripts `index.html` loads, as paths relative to `dist`. */
export function indexScripts(dist) {
  const index = join(dist, 'index.html');
  if (!existsSync(index)) {
    throw new BuildCheckError(`No index.html in ${dist}`);
  }
  const scripts = [...readFileSync(index, 'utf8').matchAll(LOCAL_SCRIPT_SRC)]
    .map((match) => match[1])
    .filter((src) => !EXTERNAL_URL.test(src))
    .map(distPath);
  if (!scripts.some((file) => MAIN_SCRIPT.test(file))) {
    throw new BuildCheckError(`No main script found in ${dist}/index.html`);
  }
  return scripts;
}

/** Bare specifier to the shared bundle's file, as the federation build maps them. */
export function sharedBundles(dist) {
  const remoteEntry = join(dist, 'remoteEntry.json');
  if (!existsSync(remoteEntry)) {
    throw new BuildCheckError(
      `No remoteEntry.json in ${dist} - not a federation build.`
    );
  }
  const { shared = [] } = JSON.parse(readFileSync(remoteEntry, 'utf8'));
  const importMap = join(dist, 'importmap.json');
  const { imports = {} } = existsSync(importMap)
    ? JSON.parse(readFileSync(importMap, 'utf8'))
    : {};
  return new Map([
    ...Object.entries(imports),
    ...shared.map(({ packageName, outFileName }) => [packageName, outFileName]),
  ]);
}

/** A script's path relative to the dist, without `./`. */
function distPath(file) {
  return posix.normalize(file);
}
