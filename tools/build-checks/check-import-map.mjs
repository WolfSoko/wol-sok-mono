// Fails when a script of a federation build imports a bare specifier its
// import map cannot resolve (#3387), which es-module-shims answers with
// "Unable to resolve specifier" at runtime, or imports a name the shared
// bundle the map resolves it to does not export (#3346), which the browser
// answers with "does not provide an export named". The optional manifest
// names the remotes whose specifiers resolve through their own
// remoteEntry.json.
//
//   node tools/build-checks/check-import-map.mjs dist/apps/angular-examples \
//     apps/angular-examples/src/assets/federation.manifest.prod.json

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BuildCheckError } from './eager-sources.mjs';
import { importMapGaps } from './unresolved-imports.mjs';

/** Runs the check; returns the exit code (0 resolved, 1 gaps, 2 cannot judge). */
export async function checkImportMap(dist, manifest) {
  if (dist === undefined) {
    console.error(
      'Usage: check-import-map.mjs <federation dist folder> [<federation manifest>]'
    );
    return 2;
  }
  try {
    const { unresolved, missing } = await importMapGaps(
      dist,
      remotesOf(manifest)
    );
    if (unresolved.size > 0) {
      console.error(
        `The import map of ${dist} cannot resolve these bare imports (skip the package in the app's federation.config.js, or share it so Native Federation builds a bundle of it):\n  ` +
          listed(unresolved)
      );
    }
    if (missing.size > 0) {
      console.error(
        `The shared bundles of ${dist} lack these imported names (Native Federation bundled an entry without them, say a CommonJS or UMD \`main\`: skip the package in the app's federation.config.js):\n  ` +
          listed(missing)
      );
    }
    if (unresolved.size > 0 || missing.size > 0) {
      return 1;
    }
    console.log(
      `Every bare import of ${dist} resolves through its import map, with the names it imports.`
    );
    return 0;
  } catch (error) {
    if (!(error instanceof BuildCheckError)) {
      throw error;
    }
    console.error(error.message);
    return 2;
  }
}

function listed(gaps) {
  return [...gaps]
    .map(
      ([imported, scripts]) =>
        `'${imported}', imported by ${scripts.join(', ')}`
    )
    .join('\n  ');
}

function remotesOf(manifest) {
  if (manifest === undefined) {
    return [];
  }
  try {
    return Object.keys(JSON.parse(readFileSync(manifest, 'utf8')));
  } catch (error) {
    throw new BuildCheckError(
      `The manifest ${manifest} could not be read (${error.message}).`
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await checkImportMap(process.argv[2], process.argv[3]);
}
