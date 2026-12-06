# Federation remotes: give the development build its own output folder ([#3235](https://github.com/WolfSoko/wol-sok-mono/issues/3235))

## Goal

The development build of each Native Federation remote writes a folder of
its own, `dist/apps/<remote>-dev`, as the shell's does since PR #3233
(#3202). A local `nx run angular-examples:serve-all` then no longer empties
the remotes' production output, and a production build (or a cache restore)
next to a running remote dev server no longer swaps its dev shared bundles
for production ones.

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
- **`outputs` list both folders** on `esbuild` and on the federation `build`
  of each remote, as the shell does, so Nx caches and restores the
  development build into its own folder and never into the production one.
- **A workspace check, `tools/ci/federation-dev-output.test.mjs`** (run by
  `npx nx test tools`): for every project with a Native Federation `build`
  target (`@angular-architects/native-federation:build`, `dev` unset):
  - the Angular build target behind its `development` configuration writes
    a different `outputPath.base` than the one behind `production`;
  - the `outputs` of that Angular target and of the federation target name
    both folders (literal `{workspaceRoot}/<base>`, or
    `{options.outputPath.base}` on the Angular target).
    It reads the targets from the `project.json` files, as the other
    `tools/ci` tests do. It covers the shell too, which nothing checked so
    far. A change to a remote's `project.json` makes only that remote
    affected, not `tools`; the check still runs on every change to `tools`
    and on the full runs, like the other `tools/ci` project checks.
- **`CLAUDE.md`** (Native Federation) says that every federated app's
  development configuration writes `dist/apps/<app>-dev` and names the check,
  in place of the shell-only sentence.

## Acceptance

1. `fourier-analysis-remote:esbuild:development` and
   `shader-examples-remote:esbuild:development` write
   `dist/apps/<remote>-dev`; `npx nx show project <remote> --json` resolves
   `outputs` of `esbuild` and `build` to both folders.
2. A production build of each remote still writes `dist/apps/<remote>`
   (deploy, `serve-static` and the shell's e2e unchanged).
3. Locally: with `npx nx serve fourier-analysis-remote` running, a
   production build of the remote leaves the dev server's page working
   (no 404 or `ngDevMode is not defined` in the console), and
   `dist/apps/fourier-analysis-remote` keeps the production files.
4. `tools/ci/federation-dev-output.test.mjs` passes on the branch and fails
   when a remote's `development` `outputPath` is removed again.
5. `npx nx affected -t lint,test,build` green; CI green.

## Open questions

None.
