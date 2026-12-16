# Spec #3403: Federation builds: a cached production build restores the -dev folder over a running dev server

## Goal

Every cached build target of the federated apps (`angular-examples`,
`fourier-analysis-remote`, `shader-examples-remote`) names in its `outputs`
only the folder of the configuration it builds. A cache hit of a production
build then restores `dist/apps/<app>` alone and never replaces a running dev
server's `dist/apps/<app>-dev`. The remotes' `serve-static` serves the
folder its `build` dependency just wrote, so their e2e runs test the
current production build.

## Non-goals

- Where the production builds, deploys, Lighthouse or the import map checks
  read from: `dist/apps/<app>` stays, with no `browser/` subfolder.
- The dev servers (`serve`, `serve-original`, `serve-all`): they already
  write `-dev` and are not cached.
- Federation work beyond these output folders.
- `bacteria-game-remote`: no federation target since #3368.

## Decisions

1. **`build-federation` is production-only.** In all three apps its
   `development` configuration goes; it keeps `production` (the default, so
   `-c production`, CI's `-c ci` fallback and `federation-shared-singletons`'
   `dependsOn` stay as they are) and its `outputs` name only
   `{workspaceRoot}/dist/apps/<app>`. Reason: the federation executor has no
   per-configuration `outputPath` (its string form moves the build into
   `browser/`), so `{options.outputPath.base}` cannot resolve there; one
   folder per target is the only way to cache exactly what was built.
2. **`build` is production-only too.** Its `development` configuration (an
   `echo`) goes in all three apps, since its `dependsOn` can only name one
   federation target. `build:development` then runs the production build
   (Nx's fallback for a configuration a target lacks); nothing calls it.
3. **The shell's development federation build becomes
   `build-federation-dev`** (`dev: true`, `target`
   `angular-examples:esbuild:development`, `outputs` only
   `{workspaceRoot}/dist/apps/angular-examples-dev`, cached with the same
   inputs and `dependsOn` as `build-federation`). `serve-file:development`
   builds it (`buildTarget`). Reason: `serve-file:development` is its only
   consumer and the issue's root fix (follow-up 2420) asks for a target of
   its own.
4. **The remotes get no development federation build.** Nothing uses
   `build:development` of a remote (`serve-all` runs their `serve`, which
   reaches `esbuild:development` through `serve-original`), so a
   `build-federation-dev` there would be dead code. Option 2 of the issue.
5. **The shell's `esbuild` outputs `{options.outputPath.base}`**, as the
   remotes' do since #3399; Nx resolves it per configuration.
6. **The remotes' `serve-static` is production-only**: no
   `defaultConfiguration`, no `configurations`. It keeps
   `dependsOn: ["build"]`, so a plain run builds the production folder it
   serves. Nx runs a configuration the target lacks with its options and
   the dependency's default, so `serve-static:development` builds and serves
   the production folder too.
7. **A guard beside `federation-dev-output.test.mjs`**: for every
   `@nx/web:file-server` target of a federated app and each of its
   configurations (and the default run), it follows `buildTarget` or the
   `dependsOn` target, with Nx's configuration fallback (the dependency's
   own configuration of that name, else its default), through
   `nx:run-commands` and federation targets to the Angular build, and fails
   when `staticFilePath` differs from that build's folder. It also fails on
   a federation or Angular build target that lists two literal `dist/apps`
   folders in `outputs`. It reuses the existing file's resolver.
8. **CLAUDE.md** "Native Federation": the sentence saying the federation
   build's `outputs` name both folders is replaced by the new shape.

## Acceptance

1. `nx show project <app> --json` for the three apps: no `build`,
   `build-federation`, `build-federation-dev` or `esbuild` target lists both
   `dist/apps/<app>` and `dist/apps/<app>-dev` as literal outputs.
2. With `nx run angular-examples:serve-all` running, two production builds
   of each app (the second a cache hit) leave the `-dev` folders' contents
   and timestamps as they were, and the dev server's page still loads.
3. `nx run <remote>:serve-static` and `serve-static:development` run
   `build-federation:production` and `build:production` and serve
   `dist/apps/<remote>`, the folder that build wrote.
4. The production folder layout stays `dist/apps/<app>`; deploys, the
   import map and lazy-shaders checks, Lighthouse and the remotes' e2e stay
   green.
5. The new guard fails when a remote's `serve-static` `staticFilePath`
   differs from the folder its build dependency writes (checked by
   reverting decision 6 locally), and passes on the change.

## Open questions

None.
