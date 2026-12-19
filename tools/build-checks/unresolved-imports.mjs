// The bare imports of a federation build that its import map cannot resolve
// (#3387). esbuild keeps every shared package external, but Native Federation
// writes an import map entry only for the packages it could build a shared
// bundle of: one whose entry point it cannot resolve (vega-embed 7.4.0, whose
// `exports` has no "." key) is dropped from the map with a log line, and
// es-module-shims throws "Unable to resolve specifier" when a chunk imports
// it at runtime. #3287 left the same gap through `ignoreUnusedDeps`.
//
// Starts at index.html's scripts, every shared bundle and every module a
// remote exposes in its remoteEntry.json, and judges every script the shared
// module graph of eager-sources.mjs reaches from them through relative
// static and dynamic imports, so lazy chunks count as well. esbuild parses
// the scripts there, so an import inside a string or comment of minified
// code counts for nothing, and neither does a CommonJS `require`.
//
// `missingExports` reports the other half of the gap (#3346): a specifier the
// map does resolve, to a shared bundle that lacks a name the script imports.
// Native Federation builds a package's shared bundle from its `main` when no
// export condition it knows matches; @assemblyscript/loader 0.28's `main` is
// a UMD file, whose bundle exports only `default`, so the lazy chunk's
// `import { instantiateStreaming }` failed to link and the page stayed blank.
// The graph loads each shared bundle a script imports, so esbuild checks
// every named import against it.

import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import {
  BuildCheckError,
  indexScripts,
  moduleGraph,
  sharedBundles,
} from './eager-sources.mjs';

const RELATIVE = /^\.\.?\//;
const ROOT_RELATIVE = /^\//;
/** URLs a browser loads without an import map entry; `node:` is none of them. */
const URL_SPECIFIER = /^(?:https?|data|blob):/i;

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
  const graph = await moduleGraph(dist, entries, { shared: resolvable });
  if (graph.scripts.every((script) => entries.includes(script))) {
    throw new BuildCheckError(
      `No script of ${dist} imports another one by a relative path - the check would inspect only the entry scripts.`
    );
  }

  const unresolved = new Map();
  const missing = new Map();
  for (const script of graph.scripts) {
    for (const { specifier } of graph.importsOf(script)) {
      if (isBare(specifier) && !isResolved(specifier)) {
        addScript(unresolved, specifier, script);
      }
    }
    for (const { specifier, name } of graph.missingNamesOf(script)) {
      if (isBare(specifier)) {
        addScript(missing, `${specifier} { ${name} }`, script);
      }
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
