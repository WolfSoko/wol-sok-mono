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
// read with es-module-lexer, the lexer es-module-shims itself uses, so an
// import inside a string or comment of minified code counts for nothing.

import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { init, parse } from 'es-module-lexer';
import {
  BuildCheckError,
  indexScripts,
  sharedBundles,
} from './eager-sources.mjs';

const RELATIVE = /^\.\.?\//;
const NOT_BARE = /^(?:\.{0,2}\/|[a-z][a-z\d+.-]*:)/i;

/**
 * Each bare specifier no entry of `importmap.json` or `remoteEntry.json`'s
 * `shared` names, to the sorted scripts importing it. A specifier naming one
 * of `remotes` (`fourier-analysis-remote/Routes`) resolves through that
 * remote's own remoteEntry.json at runtime and counts as resolved.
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
    remotes.some(
      (remote) => specifier === remote || specifier.startsWith(`${remote}/`)
    );

  const gaps = new Map();
  await init;
  for (const [script, specifiers] of moduleGraph(dist, [
    ...indexScripts(dist),
    ...resolvable.values(),
  ])) {
    for (const specifier of specifiers) {
      if (!NOT_BARE.test(specifier) && !isResolved(specifier)) {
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

/**
 * Every script reached from `entries` through relative imports, to all the
 * specifiers it imports (static, re-exported or dynamic with a string
 * literal; a computed `import(x)` names none).
 */
function moduleGraph(dist, entries) {
  const graph = new Map();
  const queue = entries.map((entry) => posix.normalize(entry));
  while (queue.length > 0) {
    const script = queue.pop();
    if (graph.has(script) || !existsSync(join(dist, script))) {
      continue;
    }
    const specifiers = importedSpecifiers(dist, script);
    graph.set(script, specifiers);
    queue.push(
      ...specifiers
        .filter((specifier) => RELATIVE.test(specifier))
        .map((specifier) => posix.join(posix.dirname(script), specifier))
    );
  }
  return graph;
}

function importedSpecifiers(dist, script) {
  const code = readFileSync(join(dist, script), 'utf8');
  try {
    const [imports] = parse(code, script);
    return imports
      .map(({ n }) => n)
      .filter((specifier) => specifier !== undefined);
  } catch (error) {
    throw new BuildCheckError(
      `${script} could not be read as a module (${error.message}).`
    );
  }
}
