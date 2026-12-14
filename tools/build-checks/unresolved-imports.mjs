// The bare imports of a federation build that its import map cannot resolve
// (#3387). esbuild keeps every shared package external, but Native Federation
// writes an import map entry only for the packages it could build a shared
// bundle of: one whose entry point it cannot resolve (vega-embed 7.4.0, whose
// `exports` has no "." key) is dropped from the map with a log line, and
// es-module-shims throws "Unable to resolve specifier" when a chunk imports
// it at runtime. #3287 left the same gap through `ignoreUnusedDeps`.
//
// Starts at index.html's scripts, every shared bundle and every module a
// remote exposes in its remoteEntry.json, and follows relative
// static and dynamic imports, so lazy chunks count as well. The scripts are
// parsed by esbuild (already a root devDependency, so no lockfile change
// releases every app), so an import inside a string or comment of minified
// code counts for nothing, and neither does a CommonJS `require`.
//
// `missingExports` reports the other half of the gap (#3346): a specifier the
// map does resolve, to a shared bundle that lacks a name the script imports.
// Native Federation builds a package's shared bundle from its `main` when no
// export condition it knows matches; @assemblyscript/loader 0.28's `main` is
// a UMD file, whose bundle exports only `default`, so the lazy chunk's
// `import { instantiateStreaming }` failed to link and the page stayed blank.
// esbuild checks each named import against the bundle it is pointed at.

import { existsSync, readFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { build } from 'esbuild';
import {
  BuildCheckError,
  indexScripts,
  sharedBundles,
} from './eager-sources.mjs';

const RELATIVE = /^\.\.?\//;
const ROOT_RELATIVE = /^\//;
/** URLs a browser loads without an import map entry; `node:` is none of them. */
const URL_SPECIFIER = /^(?:https?|data|blob):/i;
const ES_IMPORT_KINDS = new Set(['import-statement', 'dynamic-import']);
/** The esbuild namespace a shared bundle is loaded in, to read its exports. */
const SHARED_BUNDLE = 'shared-bundle';
const NO_MATCHING_EXPORT = new RegExp(
  `^No matching export in "${SHARED_BUNDLE}:(.+)" for import "(.+)"$`
);

/**
 * Each bare specifier no entry of `importmap.json` or `remoteEntry.json`'s
 * `shared` names, to the sorted scripts importing it. A specifier of the form
 * `<remote>/<module>` for one of `remotes` (`fourier-analysis-remote/Routes`)
 * resolves through that remote's own remoteEntry.json at runtime and counts
 * as resolved; the bare remote name does not, since the shell maps only the
 * remote's exposed modules.
 */
export async function unresolvedImports(dist, remotes = []) {
  return (await importMapGaps(dist, remotes)).unresolved;
}

/**
 * Each `<specifier> { <name> }` a script imports by name from a shared
 * bundle that does not export it, to the sorted scripts importing it; the
 * remotes as for `unresolvedImports`.
 */
export async function missingExports(dist, remotes = []) {
  return (await importMapGaps(dist, remotes)).missing;
}

/** Both gaps of `dist`'s import map, from one pass over its scripts. */
export async function importMapGaps(dist, remotes = []) {
  if (!existsSync(join(dist, 'importmap.json'))) {
    throw new BuildCheckError(
      `No importmap.json in ${dist} - not a federation build.`
    );
  }
  const resolvable = sharedBundles(dist);
  const isResolved = (specifier) =>
    resolvable.has(specifier) ||
    remotes.some((remote) => specifier.startsWith(`${remote}/`));

  const entries = [
    ...indexScripts(dist),
    ...resolvable.values(),
    ...exposedModules(dist),
  ].map((entry) => posix.normalize(entry));
  const graph = await moduleGraph(dist, entries, resolvable);
  if ([...graph.keys()].every((script) => entries.includes(script))) {
    throw new BuildCheckError(
      `No script of ${dist} imports another one by a relative path - the check would inspect only the entry scripts.`
    );
  }

  const unresolved = new Map();
  const missing = new Map();
  for (const [script, { specifiers, missingNames }] of graph) {
    for (const specifier of specifiers.filter(isBare)) {
      if (!isResolved(specifier)) {
        addScript(unresolved, specifier, script);
      }
    }
    for (const { specifier, name } of missingNames) {
      addScript(missing, `${specifier} { ${name} }`, script);
    }
  }
  return { unresolved: sortedGaps(unresolved), missing: sortedGaps(missing) };
}

/**
 * The modules a remote exposes, which a shell loads without its index.html:
 * their chunks may import a shared package the remote's own pages never do.
 */
function exposedModules(dist) {
  const { exposes = [] } = JSON.parse(
    readFileSync(join(dist, 'remoteEntry.json'), 'utf8')
  );
  return exposes.map(({ outFileName }) => outFileName);
}

function addScript(gaps, key, script) {
  gaps.set(key, [...(gaps.get(key) ?? []), script]);
}

function sortedGaps(gaps) {
  return new Map(
    [...gaps]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, scripts]) => [
        key,
        [...new Set(scripts)].sort((a, b) => a.localeCompare(b)),
      ])
  );
}

function isBare(specifier) {
  return !(
    RELATIVE.test(specifier) ||
    ROOT_RELATIVE.test(specifier) ||
    URL_SPECIFIER.test(specifier)
  );
}

/**
 * Every script reached from `entries` through relative imports, to all the
 * specifiers it imports (static, re-exported or dynamic with a string
 * literal; a computed `import(x)` names none) and the names it imports from
 * a shared bundle of `resolvable` that the bundle does not export.
 */
async function moduleGraph(dist, entries, resolvable) {
  const graph = new Map();
  const queue = entries.map((entry) => ({ script: entry, importer: null }));
  while (queue.length > 0) {
    const { script, importer } = queue.pop();
    if (graph.has(script)) {
      continue;
    }
    if (!existsSync(join(dist, script))) {
      throw new BuildCheckError(
        importer === null
          ? `${script} is missing from ${dist}.`
          : `${importer} imports ${script}, which is missing from ${dist}.`
      );
    }
    const imports = await inspectScript(dist, script, resolvable);
    graph.set(script, imports);
    queue.push(
      ...imports.specifiers
        .filter((specifier) => RELATIVE.test(specifier))
        .map((specifier) => ({
          script: posix.join(posix.dirname(script), specifier),
          importer: script,
        }))
    );
  }
  return graph;
}

/**
 * What `script` imports as an ES module, as esbuild parses it, and the names
 * it imports by a static import from a shared bundle of `resolvable` that
 * the bundle does not export. Only the shared bundles' own exports are read:
 * whatever they import stays external, so a bundle re-exporting `*` from
 * another module counts as exporting every name, as esbuild treats it. A
 * bundle without ES module syntax (CommonJS) is not judged either: esbuild
 * lets any name through its interop. Native Federation writes every shared
 * bundle as an ES module, so that blind spot misses no case of #3346.
 */
async function inspectScript(dist, script, resolvable) {
  const entry = resolve(dist, script);
  const specifiers = [];
  const collect = {
    name: 'collect-imports',
    setup(builder) {
      // A computed relative `import("./" + k)` becomes a glob that esbuild
      // loads itself, bypassing onResolve: only the entry is read.
      builder.onLoad({ filter: /.*/, namespace: 'file' }, ({ path }) =>
        path === entry ? undefined : { contents: '', loader: 'empty' }
      );
      builder.onLoad(
        { filter: /.*/, namespace: SHARED_BUNDLE },
        ({ pluginData }) => ({
          contents: readFileSync(pluginData.file, 'utf8'),
          loader: 'js',
        })
      );
      builder.onResolve({ filter: /.*/ }, ({ kind, path, namespace }) => {
        if (kind === 'entry-point') {
          return undefined;
        }
        if (namespace === SHARED_BUNDLE) {
          return { path, external: true };
        }
        if (ES_IMPORT_KINDS.has(kind)) {
          specifiers.push(path);
        }
        const bundle = resolvable.get(path);
        if (kind === 'import-statement' && bundle !== undefined) {
          const file = join(dist, bundle);
          if (existsSync(file)) {
            return { path, namespace: SHARED_BUNDLE, pluginData: { file } };
          }
        }
        return { path, external: true };
      });
    },
  };
  try {
    await build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      format: 'esm',
      platform: 'neutral',
      logLevel: 'silent',
      plugins: [collect],
    });
    return { specifiers, missingNames: [] };
  } catch (error) {
    const errors = error.errors ?? [];
    const missingNames = errors.map(missingName);
    if (errors.length === 0 || missingNames.includes(undefined)) {
      throw new BuildCheckError(
        `${script} could not be read as a module (${error.message}).`
      );
    }
    return { specifiers, missingNames };
  }
}

/** The specifier and name of an esbuild "No matching export" error. */
function missingName({ text }) {
  const match = NO_MATCHING_EXPORT.exec(text);
  return match === null ? undefined : { specifier: match[1], name: match[2] };
}
