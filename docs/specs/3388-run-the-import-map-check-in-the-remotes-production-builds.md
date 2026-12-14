# Spec #3388: Run the import map check in the remotes' production builds

## Goal

A federated remote whose production build imports a bare specifier its own
`importmap.json` / `remoteEntry.json` cannot resolve, or a name a shared
bundle does not export, fails its `build`, as the shell's does since #3387.
#3287 was this failure in `shader-examples-remote`: an unresolved
`@angular/animations/browser` left the standalone site blank and no build
step caught it.

## Non-goals

- Fixing a gap the check finds: each one is named in the PR or its own issue.
- The `angular-examples` shell, which #3387 covers.
- `bacteria-game-remote`: the issue's third item is obsolete. Since step 2
  of #3368 it is a plain Angular app (no `federation.config.js`, no
  `importmap.json`, no `remoteEntry.json`), so there is no import map to
  check; `check-import-map.mjs` would exit 2 on its build ("no
  importmap.json").
- The shell's `extract-i18n`, which names its `build` (a run-commands
  target); untouched here, since a change to the shell's `project.json`
  redeploys it.

## Decisions

1. **Each remote gets the shell's shape: `build-federation` and a `build`
   after it.** In `fourier-analysis-remote` and `shader-examples-remote`
   the Native Federation target `build` is renamed `build-federation`
   (outputs, configurations unchanged), and a new `build`
   (`nx:run-commands`, `dependsOn: ["build-federation"]`, `outputs: []`)
   runs `node tools/build-checks/check-import-map.mjs dist/apps/<remote>`
   in its `production` configuration and only an `echo` in `development`,
   as the shell's does. Reason: the federation executor cannot run a
   command after itself, and keeping the name `build` for the outer target
   keeps every consumer as it is: the CDK stacks' `^build`, `serve-static`'s
   `dependsOn: ["build"]`, the e2e servers and CI's `build -c=ci` (which
   falls back to `production`, so CI runs the check).
2. **No manifest argument.** A remote loads no remotes of its own; its
   specifiers resolve only through its `importmap.json` and its own
   `remoteEntry.json`'s `shared` list, which the check reads without a
   manifest.
3. **`federation-shared-singletons:test` depends on each remote's
   `build-federation` by name.** Its input takes `remoteEntry.json` from
   its direct dependencies' outputs (`transitive: false`); after the rename
   `^build` reaches only the remotes' new `build`, whose `outputs` are
   empty, so the remotes' `remoteEntry.json` would drop out of its hash. The
   shell is named there the same way already.
4. **`extract-i18n` of each remote names `:esbuild`**, the Angular build:
   its `buildTarget` named the federation target before and would name a
   run-commands target after the rename. A cleanup of the touched file.
5. **A guard keeps every federated app checked:**
   `tools/ci/federation-import-map-check.test.mjs` finds each project with
   a non-dev Native Federation target and fails unless its `build` target
   depends on that federation target and its `production` configuration
   runs `node tools/build-checks/check-import-map.mjs <the production
   folder>` (the folder the federation build resolves to, through its
   Angular build). A new remote then cannot ship without the check. It reads only
   `project.json` files, which `tools:test` takes as inputs
   (`{workspaceRoot}/**/*.json`), so `nx affected -t test` runs it on their
   change (measured for Nx 23.3 by #3436); a test asserts that every file it
   reads matches such an input, and no CI step of its own is added.
6. **Acceptance 2 is a test.** `unresolved-imports.test.mjs` already shows
   `checkImportMap` failing a broken fixture (exit 1 for an unresolved
   specifier, for a missing export). It gains one fixture shaped like a
   remote (its own name in `remoteEntry.json`, no manifest) that fails on an
   unresolved specifier and passes on a shared one, so the remotes' call
   without a manifest is covered.
7. **The check follows the modules a remote exposes** (review of PR #3454):
   `importMapGaps` also starts from every `exposes[].outFileName` of
   `remoteEntry.json`, since the shell loads `Routes-*.js` without the
   remote's `index.html`, and its chunks may import a shared package the
   remote's own pages never do (the #3287 shape). The renamed
   `build-federation` targets keep `cache: true` and the production inputs
   the `build` target default gave them; the guard checks both.
8. **Docs:** `CLAUDE.md`'s Native Federation section says the production
   `build` of the shell and of each remote ends with the check, and that
   every federated app has a `build-federation` with `build` after it.

## Acceptance

1. `npx nx run <remote>:build:production` of `fourier-analysis-remote` and
   `shader-examples-remote` runs `check-import-map.mjs` on that remote's
   folder and exits 0 on the current code (or the PR names each gap found).
2. The check is shown to fail: the remote-shaped fixture test fails on an
   unresolved specifier, and the guard test fails on a federated app whose
   production `build` lacks the check.
3. `federation-shared-singletons:test`, `tools:test` and the
   `federation-dev-output` guard pass.

## Release note

The two remotes' `project.json` changes redeploy each remote once. The
release selects the same stacks for them before and after the rename
(`node tools/ci/release-affected.mjs --files=<both project.json> --target=deploy`:
`fourier-analysis-remote-cdk`, `shader-examples-remote-cdk`, and
`angular-examples-cdk` and `portfolio-cdk`, which depend on the remotes in
the project graph). The shell's own files are untouched.

## Open questions

None.
