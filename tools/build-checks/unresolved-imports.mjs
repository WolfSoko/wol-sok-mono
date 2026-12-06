// The bare imports of a federation build that its import map cannot resolve
// (#3387). esbuild keeps every shared package external, but Native Federation
// writes an import map entry only for the packages it could build a shared
// bundle of: one whose entry point it cannot resolve (vega-embed 7.4.0, whose
// `exports` has no "." key) is dropped from the map with a log line, and
// es-module-shims throws "Unable to resolve specifier" when a chunk imports
// it at runtime. #3287 left the same gap through `ignoreUnusedDeps`.
//
// Starts at index.html's scripts and every shared bundle and follows relative
// static and dynamic imports, so lazy chunks count as well. The scripts are
// parsed by esbuild (already a root devDependency, so no lockfile change
// releases every app), so an import inside a string or comment of minified
// code counts for nothing, and neither does a CommonJS `require`.

import { existsSync } from 'node:fs';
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

/**
 * Each bare specifier no entry of `importmap.json` or `remoteEntry.json`'s
 * `shared` names, to the sorted scripts importing it. A specifier of the form
 * `<remote>/<module>` for one of `remotes` (`fourier-analysis-remote/Routes`)
 * resolves through that remote's own remoteEntry.json at runtime and counts
 * as resolved; the bare remote name does not, since the shell maps only the
 * remote's exposed modules.
 */
export async function unresolvedImports(dist, remotes = []) {
  if (!existsSync(join(dist, 'importmap.json'))) {
    throw new BuildCheckError(
      `No importmap.json in ${dist} - not a federation build.`
    );
  }
  const resolvable = sharedBundles(dist);
  const isResolved = (specifier) =>
    resolvable.has(specifier) ||
    remotes.some((remote) => specifier.startsWith(`${remote}/`));

  const entries = [...indexScripts(dist), ...resolvable.values()].map((entry) =>
    posix.normalize(entry)
  );
  const graph = await moduleGraph(dist, entries);
  if ([...graph.keys()].every((script) => entries.includes(script))) {
    throw new BuildCheckError(
      `No script of ${dist} imports another one by a relative path - the check would inspect only the entry scripts.`
    );
  }

  const gaps = new Map();
  for (const [script, specifiers] of graph) {
    for (const specifier of specifiers.filter(isBare)) {
      if (!isResolved(specifier)) {
        gaps.set(specifier, [...(gaps.get(specifier) ?? []), script]);
      }
    }
  }
  return new Map(
    [...gaps]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([specifier, scripts]) => [
        specifier,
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
 * literal; a computed `import(x)` names none).
 */
async function moduleGraph(dist, entries) {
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
    const specifiers = await importedSpecifiers(dist, script);
    graph.set(script, specifiers);
    queue.push(
      ...specifiers
        .filter((specifier) => RELATIVE.test(specifier))
        .map((specifier) => ({
          script: posix.join(posix.dirname(script), specifier),
          importer: script,
        }))
    );
  }
  return graph;
}

/** What `script` imports as an ES module, as esbuild parses it. */
async function importedSpecifiers(dist, script) {
  const entry = resolve(dist, script);
  const specifiers = [];
  const collect = {
    name: 'collect-imports',
    setup(builder) {
      // A computed relative `import("./" + k)` becomes a glob that esbuild
      // loads itself, bypassing onResolve: only the entry is read.
      builder.onLoad({ filter: /.*/ }, ({ path }) =>
        path === entry ? undefined : { contents: '', loader: 'empty' }
      );
      builder.onResolve({ filter: /.*/ }, ({ kind, path }) => {
        if (kind === 'entry-point') {
          return undefined;
        }
        if (ES_IMPORT_KINDS.has(kind)) {
          specifiers.push(path);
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
  } catch (error) {
    throw new BuildCheckError(
      `${script} could not be read as a module (${error.message}).`
    );
  }
  return specifiers;
}
