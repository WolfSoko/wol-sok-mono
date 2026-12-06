# Federation remotes: give the development build its own output folder ([#3235](https://github.com/WolfSoko/wol-sok-mono/issues/3235))

## Goal

The development build of each Native Federation remote writes a folder of
its own, `dist/apps/<remote>-dev`, as the shell's does since PR #3233
(#3202). A local `nx run angular-examples:serve-all` then no longer empties
the remotes' production output, and a production build (or a cache restore)
next to a running remote dev server no longer swaps its dev shared bundles
for production ones (the cache restore of the federation `build`, see
Decisions, stays a follow-up).

A check keeps it so for every federated app, today's and the next.

## Cause

The federation dev server (`serve`, `dev: true`) clears its build's output
folder on start and writes its import map, `remoteEntry.json` and the
`-dev.js` shared bundles there. In `fourier-analysis-remote` and
`shader-examples-remote` the `esbuild` target's `development` configuration
sets no `outputPath`, so it inherits `options.outputPath`,
`dist/apps/<remote>`, the folder the production build, `serve-static` (the
remotes' e2e) and the deploys read.

## Non-goals

- **`bacteria-game-remote` stays as it is.** The issue predates #3368, which
  made it a plain Angular app: its `serve` and `serve-emulator` are Angular's
  dev server, which builds in memory and writes nothing to `dist`, so the
  cause above no longer applies there. Its e2e build already has its own
  folder (`esbuild-e2e`, `dist/apps/bacteria-game-remote-e2e`). Changing its
  `esbuild` would also touch the `esbuild`/`esbuild-e2e` equality of
  `src/e2e-build.spec.ts` for no gain.
- **`serve-static` keeps serving `dist/apps/<remote>`.** Each remote's e2e
  starts `<remote>:serve-static` without a configuration, so its `build`
  dependency runs the production build (Nx hands a dependency no
  configuration it resolved by default), and the server must keep reading
  the production folder. Its empty `development`/`production` configurations
  stay as they are.
- No change to `tools/federation/workspace-federation.js`, the shell, the
  manifests or the remotes' sources.

## Decisions

- **`outputPath` in the `development` configuration of each remote's
  `esbuild`**: `{ "base": "dist/apps/<remote>-dev", "browser": "" }`, the
  same shape as the shell's. The federation `build:development` and `serve`
  both reach it through `esbuild:development` (`serve` through
  `serve-original:development`), so no other target needs a path.
- **`outputs` per folder.** The remotes' `esbuild` names
  `{options.outputPath.base}`, which Nx resolves per configuration, so a
  cached production `esbuild` never restores into the dev folder or the
  other way round. The federation `build` has no `outputPath` of its own
  (the builder's string `outputPath` would change the folder layout), so it
  lists both folders literally, as the shell does; a cache hit of it
  restores both. That is no worse than before, when both shared one folder,
  and is raised to the manager as a follow-up covering the shell too.
- **A workspace check, `tools/ci/federation-dev-output.test.mjs`** (run by
  `npx nx test tools` and, since a remote's `project.json` change makes only
  that remote affected, by an uncached step "Federated apps keep their dev
  output apart" in `ci-cd.yml` on every run, which the test keeps): it
  follows every configuration of every Native Federation target, the dev
  server `serve` included (through `serve-original`'s `buildTarget`), to the
  folder its Angular build writes (a federation target may set no `outputPath`
  of its own, since its string form changes the layout), and
  fails where a `dev` run writes a folder a production run writes (or one
  inside the other, since clearing one clears both), or a
  build's federation and Angular targets miss its folder in `outputs`.
  It covers the shell too, which nothing checked so far.
- **`CLAUDE.md`** (Native Federation) says that every federated app's
  development configuration writes `dist/apps/<app>-dev` and names the check,
  in place of the shell-only sentence.

## Acceptance

1. `fourier-analysis-remote:esbuild:development` and
   `shader-examples-remote:esbuild:development` write
   `dist/apps/<remote>-dev`; their `esbuild` `outputs` name
   `{options.outputPath.base}`, which the task runner resolves per
   configuration (production: `dist/apps/<remote>`, development:
   `dist/apps/<remote>-dev`), and their federation `build` lists both
   folders.
2. A production build of each remote still writes `dist/apps/<remote>`
   (deploy, `serve-static` and the shell's e2e unchanged).
3. Locally: with `npx nx serve fourier-analysis-remote` running, a
   production build of the remote leaves the dev server's page working
   (no 404 or `ngDevMode is not defined` in the console), and
   `dist/apps/fourier-analysis-remote` keeps the production files.
4. `tools/ci/federation-dev-output.test.mjs` passes on the branch and fails
   when a remote's `development` `outputPath` is removed again.
5. `npx nx affected -t lint,lint-templates,test,typecheck-specs,build` green; CI green.

## Open questions

None.
