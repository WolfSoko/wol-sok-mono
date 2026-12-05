// Fails when a script of a federation build imports a bare specifier its
// import map cannot resolve (#3387), which es-module-shims answers with
// "Unable to resolve specifier" at runtime. The optional manifest names the
// remotes whose specifiers resolve through their own remoteEntry.json.
//
//   node tools/build-checks/check-import-map.mjs dist/apps/angular-examples \
//     apps/angular-examples/src/assets/federation.manifest.prod.json

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BuildCheckError } from './eager-sources.mjs';
import { unresolvedImports } from './unresolved-imports.mjs';

/** Runs the check; returns the exit code (0 resolved, 1 gaps, 2 cannot judge). */
export async function checkImportMap(dist, manifest) {
  if (dist === undefined) {
    console.error(
      'Usage: check-import-map.mjs <federation dist folder> [<federation manifest>]'
    );
    return 2;
  }
  try {
    const gaps = await unresolvedImports(dist, remotesOf(manifest));
    if (gaps.size > 0) {
      console.error(
        `The import map of ${dist} cannot resolve these bare imports (skip the package in the app's federation.config.js, or share it so Native Federation builds a bundle of it):\n  ` +
          [...gaps]
            .map(
              ([specifier, scripts]) =>
                `'${specifier}', imported by ${scripts.join(', ')}`
            )
            .join('\n  ')
      );
      return 1;
    }
    console.log(
      `Every bare import of ${dist} resolves through its import map.`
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
