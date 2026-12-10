// Fails when a script of the game's build imports the script index.html
// starts (`main-*.js`), statically or with `import()` (#3393).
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
//   node tools/bacteria-game/check-stable-chunks.mjs dist/apps/bacteria-game-remote

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  assertDistFolder,
  BuildCheckError,
  indexScripts,
  relativeImports,
} from '../build-checks/eager-sources.mjs';

const MAIN_SCRIPT = /^main-[\w-]+\.js$/;

/** Runs the check on `dist`; returns the exit code. */
export function checkStableChunks(dist) {
  try {
    return reportImportersOfMain(dist);
  } catch (error) {
    if (!(error instanceof BuildCheckError)) {
      throw error;
    }
    console.error(error.message);
    return 2;
  }
}

function reportImportersOfMain(dist) {
  assertDistFolder(dist);
  const main = indexScripts(dist).find((file) => MAIN_SCRIPT.test(file));
  const scripts = readdirSync(dist).filter((file) => file.endsWith('.js'));
  const importers = scripts.filter((file) =>
    relativeImports(readFileSync(join(dist, file), 'utf8')).includes(main)
  );
  if (importers.length > 0) {
    console.error(
      `${importers.length} scripts import ${main}, so every release renames them all ` +
        '(is NG_BUILD_OPTIMIZE_CHUNKS=false in apps/bacteria-game-remote/.env still read?):\n  ' +
        importers.join('\n  ')
    );
    return 1;
  }
  console.log(
    `Chunks stay stable: none of ${scripts.length} scripts imports ${main}.`
  );
  return 0;
}

function main(dist) {
  if (dist === undefined) {
    console.error(
      'Usage: check-stable-chunks.mjs <dist folder with index.html>'
    );
    return 2;
  }
  return checkStableChunks(dist);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv[2]);
}
