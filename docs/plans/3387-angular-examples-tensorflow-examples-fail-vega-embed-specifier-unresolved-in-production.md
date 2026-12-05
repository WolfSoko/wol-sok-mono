# Plan: tensorflow examples fail, 'vega-embed' unresolved ([#3387](https://github.com/WolfSoko/wol-sok-mono/issues/3387))

Spec: `docs/specs/3387-angular-examples-tensorflow-examples-fail-vega-embed-specifier-unresolved-in-production.md`.

Branch `3387-angular-examples-vega-embed-import-map` off `main`, one PR
"Closes #3387".

1. **Check, test first.** `tools/build-checks/unresolved-imports.test.mjs`
   (node:test, `distFixture`): a chunk importing a bare specifier no map
   names is reported with its importer; specifiers named by `importmap.json`
   `imports`, by `remoteEntry.json` `shared` and by a remote of the manifest
   are not; a chunk behind a relative dynamic `import()` and one behind a
   shared bundle are followed; missing `index.html`, `remoteEntry.json` or
   `importmap.json` throws `BuildCheckError`. Then
   `tools/build-checks/unresolved-imports.mjs` (traversal and collection,
   reusing `sharedBundles` and the index-script reading of
   `eager-sources.mjs`, exported where needed) and the CLI
   `tools/build-checks/check-import-map.mjs` (exit 0/1/2). Run
   `node --test tools/build-checks/` and the CLI on `main`'s production
   build: exits 1, names `vega-embed` and both component chunks. Commit with
   spec and plan.
2. **Wire it into the shell's build.** `apps/angular-examples/project.json`,
   target `build`, configuration `production`: run `check-import-map.mjs
   dist/apps/angular-examples apps/angular-examples/src/assets/federation.manifest.prod.json`
   after `check-lazy-shaders.mjs`, and add the new scripts and the manifest to
   the target's inputs if `release-affected.test.mjs` asks for it. Still red
   on `main`'s code. Commit.
3. **e2e test.** `apps/angular-examples/e2e/tensorflow-examples.spec.ts`
   with the `page-diagnostics` fixture: `/tensorflowExamples/polynomialregression`
   shows a `.vega-embed` chart; both pages record no page error and no
   "Unable to resolve specifier" console error. Run it against the dev
   server (port of its own, learning L899): red on `main`. Commit.
4. **Fix.** `apps/angular-examples/federation.config.js`: `skip: ['vega-embed']`
   with a comment on the exports-resolver gap. Production build: both checks
   exit 0; e2e green. Commit.
5. **Docs.** CLAUDE.md, Native Federation section: the check in the shell's
   production `build`, and that an app-only package Native Federation cannot
   resolve is skipped in that app's config. Commit.
6. **Checks.** `npx oxfmt` on the touched files, `npx nx affected -t
   lint,lint-templates,test,typecheck-specs,typecheck-tools`, the shell's
   production build, the e2e tests of `angular-examples`.
