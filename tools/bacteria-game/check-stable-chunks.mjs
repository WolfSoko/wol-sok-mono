// Fails when a script of the game's build imports the script index.html
// starts (`main-*.js`), statically or with `import()` (#3393), when a script
// loaded at start holds engine code, or when a script with the Firebase SDK
// imports engine code (#3427).
//
// `main` names the game's chunk behind its `import()`, so every game change
// gives it a new name, and every script that imports it gets one too. Angular's
// chunk optimizer folds the whole start, Angular included, into `main` and
// lets the lazy chunks import it from there: each release then renamed every
// script, and the PWA's service worker downloaded all of them again.
// `apps/bacteria-game-remote/.env` turns the optimizer off, so esbuild keeps
// Angular, Material and Firebase in chunks whose names change only with their
// content. This check keeps it that way.
//
// esbuild also renames every chunk that imports a renamed chunk. The start
// therefore holds of the engine only the files of its narrow entries
// (`/site`, `/texts`, `/guards`), which change with their content alone, and
// the chunks with the Firebase SDK (about 850 kB) import no engine code, so
// an engine release leaves both alone. Both rules follow static imports only:
// a script loaded with `import()` waits for its own route or `@defer` block.
//
//   node tools/bacteria-game/check-stable-chunks.mjs dist/apps/bacteria-game-remote

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  assertDistFolder,
  BuildCheckError,
  indexScripts,
  leakedSources,
  mainScript,
  moduleGraph,
} from '../build-checks/eager-sources.mjs';

const ENGINE_SOURCES = 'libs/features/bacteria-engine/src/';
/** The engine's files the start may hold: those of its narrow entries. */
export const START_ENGINE_SOURCES = [
  `${ENGINE_SOURCES}lib/site/`,
  `${ENGINE_SOURCES}lib/i18n/engine-texts.ts`,
  `${ENGINE_SOURCES}lib/i18n/en/`,
  `${ENGINE_SOURCES}lib/state/is-object.ts`,
];
const FIREBASE_SOURCES = 'node_modules/@firebase/';

/** True for an engine source whose change may rename the scripts holding it. */
function isVolatileEngineSource(source) {
  const at = source.indexOf(ENGINE_SOURCES);
  if (at === -1) {
    return false;
  }
  const path = source.slice(at);
  return !START_ENGINE_SOURCES.some((allowed) => path.startsWith(allowed));
}

/** Runs the check on `dist`; returns the exit code. */
export async function checkStableChunks(dist) {
  try {
    assertDistFolder(dist);
    const main = mainScript(dist);
    const scripts = readdirSync(dist).filter((file) => file.endsWith('.js'));
    // index.html may start a script below the top level
    const graph = await moduleGraph(dist, [...scripts, ...indexScripts(dist)]);
    const failures = [
      reportImportersOfMain(graph, scripts, main),
      reportEngineAtStart(dist, graph),
      reportFirebaseImportingEngine(dist, graph),
    ];
    return failures.some(Boolean) ? 1 : 0;
  } catch (error) {
    if (!(error instanceof BuildCheckError)) {
      throw error;
    }
    console.error(error.message);
    return 2;
  }
}

/** True when a script imports main. */
function reportImportersOfMain(graph, scripts, main) {
  const others = scripts.filter((file) => file !== main);
  const importers = others.filter((file) =>
    graph.relativeImports(file).includes(main)
  );
  if (importers.length > 0) {
    console.error(
      `${importers.length} ${importers.length === 1 ? 'script imports' : 'scripts import'} ${main}, so each release renames them along with it ` +
        '(is NG_BUILD_OPTIMIZE_CHUNKS=false in apps/bacteria-game-remote/.env still read, ' +
        'and not overridden by the shell?):\n  ' +
        importers.join('\n  ')
    );
    return true;
  }
  console.log(
    `Chunks stay stable: none of the ${others.length} other scripts imports ${main}.`
  );
  return false;
}

/** True when a script loaded at start holds engine code. */
function reportEngineAtStart(dist, graph) {
  const start = graph.reachedStatically(indexScripts(dist));
  const leaks = leakedSources(dist, start, isVolatileEngineSource);
  if (leaks.length > 0) {
    console.error(
      'The start holds engine code, so each engine change renames its scripts ' +
        '(import the engine through /site, /texts or /guards there, never its main entry):\n  ' +
        summarized(leaks).join('\n  ')
    );
    return true;
  }
  console.log('The start holds no engine code beyond its narrow entries.');
  return false;
}

/** True when a script with the Firebase SDK imports engine code. */
function reportFirebaseImportingEngine(dist, graph) {
  const firebaseScripts = mappedScripts(dist).filter(
    (file) => leakedSources(dist, [file], isFirebaseSource).length > 0
  );
  const leaks = firebaseScripts.flatMap((file) =>
    leakedSources(
      dist,
      graph.reachedStatically([file]),
      isVolatileEngineSource
    ).map((leak) => `${file} -> ${leak}`)
  );
  if (leaks.length > 0) {
    console.error(
      'A script with the Firebase SDK imports engine code, so each engine change ' +
        'renames it:\n  ' +
        summarized(leaks).join('\n  ')
    );
    return true;
  }
  console.log(
    `None of the ${firebaseScripts.length} scripts with the Firebase SDK imports engine code.`
  );
  return false;
}

/**
 * `leaks` (`<scripts>: <source>`) by script, each with its first source and
 * the count of the others: a whole engine chunk lists about a hundred.
 */
function summarized(leaks) {
  const byScript = Map.groupBy(leaks, (leak) =>
    leak.slice(0, leak.lastIndexOf(': '))
  );
  return [...byScript].map(([script, found]) => {
    const first = found[0].slice(script.length + 2);
    const more = found.length - 1;
    return more > 0
      ? `${script}: ${first} and ${more} more`
      : `${script}: ${first}`;
  });
}

function isFirebaseSource(source) {
  return source.includes(FIREBASE_SOURCES);
}

/** The scripts with a source map: the service workers have none. */
function mappedScripts(dist) {
  return readdirSync(dist).filter(
    (file) => file.endsWith('.js') && existsSync(join(dist, `${file}.map`))
  );
}

async function cli(dist) {
  if (dist === undefined) {
    console.error(
      'Usage: check-stable-chunks.mjs <dist folder with index.html>'
    );
    return 2;
  }
  return checkStableChunks(dist);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await cli(process.argv[2]);
}
