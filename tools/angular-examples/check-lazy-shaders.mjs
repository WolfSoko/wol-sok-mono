// Fails when the built-in shaders of @wolsok/loading-wave (its secondary
// entry `@wolsok/loading-wave/shaders`) reach what the shell loads at start:
// the scripts index.html starts, the bootstrap chunk behind main.ts' async
// boundary, every chunk they import statically and the shared bundles
// (the main `_wolsok_loading_wave-*.js` among them) they import by name.
// Only the lazy playground (/loadingWavePlayground) may load them (#3278).
//
//   node tools/angular-examples/check-lazy-shaders.mjs dist/apps/angular-examples

import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BuildCheckError,
  indexScripts,
  leakedSources,
  moduleGraph,
  sharedBundles,
} from '../build-checks/eager-sources.mjs';

const WORKSPACE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const SHADERS_ENTRY = 'libs/public/ws-loading-wave/shaders/src/index.ts';
export const MAIN_ENTRY = '@wolsok/loading-wave';
const SHADERS_PACKAGE = `${MAIN_ENTRY}/shaders`;

const SCRIPT_EXTENSION = /\.[cm]?[jt]s$/;
// `export type … from` is captured too, to be left out: types have no code
// that a source map could name
const RELATIVE_RE_EXPORT =
  /export\s+(type\s+)?(\*|\{[^}]*\})(?:\s+as\s+[\w$]+)?\s+from\s+["'](\.{1,2}\/[^"']+)["']/g;

/**
 * The workspace paths of the modules the shaders entry re-exports, as the
 * source maps name them (`…/x.shader.ts`). Each must exist, so a specifier
 * the check cannot map to a source file fails rather than matching nothing.
 */
export function shaderSources(
  workspaceRoot = WORKSPACE_ROOT,
  entry = SHADERS_ENTRY
) {
  const code = readFileSync(join(workspaceRoot, entry), 'utf8');
  const sources = [...code.matchAll(RELATIVE_RE_EXPORT)]
    .filter(([, typeOnly, names]) => !typeOnly && !onlyTypes(names))
    .map(([, , , specifier]) => {
      const source = sourceFile(posix.join(posix.dirname(entry), specifier));
      if (!existsSync(join(workspaceRoot, source))) {
        throw new BuildCheckError(
          `${entry} re-exports '${specifier}', but ${source} does not exist.`
        );
      }
      return source;
    });
  if (sources.length === 0) {
    throw new BuildCheckError(`No re-exports found in ${entry}.`);
  }
  return sources;
}

/** Runs the check on `dist`; returns the exit code. */
export async function checkLazyShaders(dist, sources = shaderSources()) {
  const shared = sharedBundles(dist);
  const shadersBundle = shared.get(SHADERS_PACKAGE);
  const start = indexScripts(dist);
  const graph = await moduleGraph(
    dist,
    shadersBundle === undefined ? start : [...start, shadersBundle],
    { shared }
  );
  const scripts = graph.reachedStatically(start, {
    followShared: true,
    crossMainBoundary: true,
  });
  const mainBundle = shared.get(MAIN_ENTRY);
  if (mainBundle === undefined || !scripts.includes(mainBundle)) {
    throw new BuildCheckError(
      `The shared bundle of ${MAIN_ENTRY} is not among the scripts loaded at start - the check would inspect the wrong set.`
    );
  }
  assertShadersBundleHolds(dist, graph, shadersBundle, sources);
  const leaks = leakedSources(dist, scripts, (source) =>
    sources.some((shader) => isSource(source, shader))
  );
  if (leaks.length > 0) {
    console.error(
      `The shaders of ${MAIN_ENTRY}/shaders leaked into what the shell loads at start:\n  ` +
        leaks.join('\n  ')
    );
    return 1;
  }
  console.log(
    `The shaders of ${MAIN_ENTRY}/shaders stay lazy: none of ${scripts.length} scripts loaded at start holds them:\n  ` +
      scripts.join('\n  ')
  );
  return 0;
}

/**
 * Every shader source must show up in the shaders' own bundle or the chunks
 * it imports (esbuild moves code two shared bundles have in common into an
 * `@nf-internal` chunk): proof that the matching works on this build, as the
 * main bundle's presence proves the traversal does.
 */
function assertShadersBundleHolds(dist, graph, bundle, sources) {
  if (bundle === undefined) {
    throw new BuildCheckError(`No shared bundle of ${SHADERS_PACKAGE}.`);
  }
  // other shared bundles it imports count too: a shader found only in the
  // main bundle is reported as a leak there anyway
  const scripts = graph.reachedStatically([bundle], { followShared: true });
  const unmatched = sources.filter(
    (shader) =>
      leakedSources(dist, scripts, (source) => isSource(source, shader))
        .length === 0
  );
  if (unmatched.length > 0) {
    throw new BuildCheckError(
      `${bundle} and its imports hold none of ${unmatched.join(', ')} - the check would match nothing.`
    );
  }
}

/** `{ type A, type B }`: names that are all types, so nothing reaches a bundle. */
function onlyTypes(names) {
  if (!names.startsWith('{')) {
    return false;
  }
  const members = names
    .slice(1, -1)
    .split(',')
    .map((member) => member.trim())
    .filter((member) => member !== '');
  return (
    members.length > 0 && members.every((member) => /^type\s/.test(member))
  );
}

/** A TypeScript module's file: `./x` and `./x.js` both name `x.ts`. */
function sourceFile(path) {
  if (path.endsWith('.js')) {
    return `${path.slice(0, -'.js'.length)}.ts`;
  }
  return SCRIPT_EXTENSION.test(path) ? path : `${path}.ts`;
}

function isSource(mapSource, shader) {
  return mapSource === shader || mapSource.endsWith(`/${shader}`);
}

async function main(dist) {
  if (dist === undefined) {
    console.error(
      'Usage: check-lazy-shaders.mjs <dist folder with index.html>'
    );
    return 2;
  }
  try {
    return await checkLazyShaders(dist);
  } catch (error) {
    if (!(error instanceof BuildCheckError)) {
      throw error;
    }
    console.error(error.message);
    return 2;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main(process.argv[2]);
}
