// Fails when the game's admin area (ADR 0012) reaches what every visitor
// loads at start: the scripts index.html starts and every chunk they import
// statically. The admin lib must stay in the chunks its lazy `/admin` route
// fetches (#3282).
//
//   node tools/bacteria-game/check-lazy-admin.mjs dist/apps/bacteria-game-remote

import { pathToFileURL } from 'node:url';
import {
  assertDistFolder,
  BuildCheckError,
  eagerScripts,
  leakedSources,
} from '../build-checks/eager-sources.mjs';

const ADMIN_SOURCES = 'libs/features/lazy/bacteria-wars-admin/';
export const MAIN_SOURCE = 'apps/bacteria-game-remote/src/main.ts';

/** Runs the check on `dist`; returns the exit code. */
export async function checkLazyAdmin(dist) {
  try {
    return await reportLeaks(dist);
  } catch (error) {
    if (!(error instanceof BuildCheckError)) {
      throw error;
    }
    console.error(error.message);
    return 2;
  }
}

async function reportLeaks(dist) {
  assertDistFolder(dist);
  const scripts = await eagerScripts(dist);
  assertMainReached(dist, scripts);
  const leaks = leakedSources(dist, scripts, (source) =>
    source.includes(ADMIN_SOURCES)
  );
  if (leaks.length > 0) {
    console.error(
      'The admin area leaked into what every visitor loads at start:\n  ' +
        leaks.join('\n  ')
    );
    return 1;
  }
  console.log(
    `The admin area stays lazy: none of ${scripts.length} scripts loaded at start holds it:\n  ` +
      scripts.join('\n  ')
  );
  return 0;
}

/**
 * The app's entry must be among the scripts: proof that the check inspects
 * the game's build, not some other folder with an index.html.
 */
function assertMainReached(dist, scripts) {
  const holders = leakedSources(dist, scripts, (source) =>
    source.endsWith(MAIN_SOURCE)
  );
  if (holders.length === 0) {
    throw new BuildCheckError(
      `None of the scripts loaded at start holds ${MAIN_SOURCE} - the check would inspect the wrong set.`
    );
  }
}

async function main(dist) {
  if (dist === undefined) {
    console.error('Usage: check-lazy-admin.mjs <dist folder with index.html>');
    return 2;
  }
  return checkLazyAdmin(dist);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main(process.argv[2]);
}
