// Fails when the game's legal pages (`/privacy`, `/impressum`) reach the
// game or Firebase: the chunk of each page and every chunk it imports
// statically must hold neither the game's component nor Firestore or Auth.
// The pages are static text, opened directly by search engines and Play
// Console, and once loaded about 2.5 MB through the lib's index (#3416).
//
//   node tools/bacteria-game/check-light-legal-pages.mjs dist/apps/bacteria-game-remote

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  assertDistFolder,
  BuildCheckError,
  importedScripts,
  leakedSources,
} from '../build-checks/eager-sources.mjs';

export const LEGAL_PAGES = [
  'apps/bacteria-game-remote/src/app/privacy/privacy.component.ts',
  'apps/bacteria-game-remote/src/app/impressum/impressum.component.ts',
];
export const GAME_COMPONENT =
  'libs/features/lazy/bacteria-game/src/lib/bacteria-game.component.ts';
const FIREBASE_SOURCES = [
  'node_modules/@firebase/firestore/',
  'node_modules/@firebase/auth/',
];

/** True for a source no legal page may load. */
function isHeavy(source) {
  return (
    source.endsWith(GAME_COMPONENT) ||
    FIREBASE_SOURCES.some((folder) => source.includes(folder))
  );
}

/** Runs the check on `dist`; returns the exit code. */
export function checkLightLegalPages(dist) {
  try {
    return reportLeaks(dist);
  } catch (error) {
    if (!(error instanceof BuildCheckError)) {
      throw error;
    }
    console.error(error.message);
    return 2;
  }
}

function reportLeaks(dist) {
  assertDistFolder(dist);
  // Scripts without a source map (the service workers) are no chunks of the
  // app; one a page imports without its map fails in `leakedSources`.
  const scripts = readdirSync(dist).filter(
    (file) => file.endsWith('.js') && existsSync(join(dist, `${file}.map`))
  );
  const leaks = [];
  for (const page of LEGAL_PAGES) {
    const loaded = importedScripts(dist, pageChunks(dist, scripts, page));
    leaks.push(...leakedSources(dist, loaded, isHeavy));
    console.log(
      `${page} loads ${loaded.length} scripts:\n  ${loaded.join('\n  ')}`
    );
  }
  if (leaks.length > 0) {
    console.error(
      'A legal page loads the game or Firebase:\n  ' +
        [...new Set(leaks)].join('\n  ')
    );
    return 1;
  }
  console.log('The legal pages load neither the game nor Firebase.');
  return 0;
}

/** The scripts whose source map names `page`; throws when none does. */
function pageChunks(dist, scripts, page) {
  const chunks = scripts.filter(
    (file) =>
      leakedSources(dist, [file], (source) => source.endsWith(page)).length > 0
  );
  if (chunks.length === 0) {
    throw new BuildCheckError(
      `No script holds ${page} - the check would inspect nothing.`
    );
  }
  return chunks;
}

function main(dist) {
  if (dist === undefined) {
    console.error(
      'Usage: check-light-legal-pages.mjs <dist folder with index.html>'
    );
    return 2;
  }
  return checkLightLegalPages(dist);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv[2]);
}
