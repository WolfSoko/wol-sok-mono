# Plan: Build checks: one esbuild-based module graph for check-lazy-shaders, check-lazy-admin and check-import-map ([#3391](https://github.com/WolfSoko/wol-sok-mono/issues/3391))

Spec: `docs/specs/3391-build-checks-one-esbuild-based-module-graph-for-check-lazy-shaders-check-lazy-admin-and-check-import-map.md`.
Branch `3391-build-checks-esbuild-module-graph` off `main`. Checks before each
commit: `npx nx test tools`, `npx nx lint tools`, `npx nx run
tools:typecheck-tools`, `npx nx format:write`.

## 0. Baseline

- Build `angular-examples`, `bacteria-game-remote`, `fourier-analysis-remote`
  and `shader-examples-remote` in production on `main` (done), copy the
  dists aside and keep each check's output and exit code on them.

## 1. The graph, test first

- `tools/build-checks/eager-sources.test.mjs`: new `describe('moduleGraph')`:
  static, re-export and dynamic imports with the script each resolves to;
  `../` and nested folders; a bare specifier `shared` maps loads its bundle,
  others stay external; a string literal holding `import"./chunk-X.js"` and
  one holding a mapped bare specifier are no imports (acceptance 2); a
  computed `import("./"+k)` names nothing; a missing entry or imported
  script exits as `BuildCheckError` naming the importer; a parse error does
  too; a named import a shared bundle lacks lands as `{ specifier, name }`
  on the importer. `eagerScripts` and the walks turn `async`; the
  `relativeImports(code)` cases become cases of `graph.relativeImports`.
- Run `npx nx test tools`: red.
- `tools/build-checks/eager-sources.mjs`: `moduleGraph` (one esbuild build,
  the plugin of spec decision 1), `ModuleGraph` with `reachedStatically`,
  `relativeImports`, `importsOf` and `missingNamesOf`; `eagerScripts` on top;
  `STATIC_IMPORT`, `DYNAMIC_IMPORT`, `RELATIVE_SCRIPT`, the file walk and
  `relativeImports(code)` go; the header names the users anew.
- Commit: `refactor(tools): one esbuild module graph for the build checks`
  (with spec and plan).

## 2. Import map check on the graph

- `tools/build-checks/unresolved-imports.mjs`: `importMapGaps` builds the
  graph and judges it; its `moduleGraph`, `inspectScript` and the
  `SHARED_BUNDLE` namespace go. `unresolved-imports.test.mjs`: unchanged
  cases stay green; the case "passes a bundle that re-exports everything of
  another module" keeps passing for an external module, plus one case where
  the re-exported module is a shared bundle that lacks the name.
- Commit: `refactor(tools): check-import-map reads the shared module graph`.

## 3. The lazy checks on the graph

- `check-lazy-shaders.mjs`, `check-lazy-admin.mjs`: `async`, one graph each,
  the CLI awaits; their specs `await`.
- `check-stable-chunks.mjs`, `check-light-legal-pages.mjs`: one graph over
  their scripts, `graph.relativeImports` and `graph.reachedStatically`;
  their specs `await`.
- Commit: `refactor(tools): the lazy-start checks read the shared module graph`.

## 4. Docs

- `CLAUDE.md`, Native Federation: the import map check's bullet (a shared
  bundle's own imports are followed now) and the shaders check's line on
  the shared traversal.
- Commit: `docs(tools): the build checks share one module graph`.

## 5. Verify on the production builds (acceptance 4)

- Run every check on the baseline dists with the branch's code and diff the
  output and exit codes against step 0; time the shell's import map check.
- Open the PR (`Closes #3391`), review, list the acceptance results in its
  description.
