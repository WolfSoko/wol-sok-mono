# #3346 angular-examples: `/webassemblyTests` renders a blank page

## Goal

`/webassemblyTests` (lib `@wolsok/feat-wasm-test`, loader `@wolsok/fib-wasm-api`) renders its Fibonacci card and runs both calculations again on the dev server and on the production build, and CI fails when the page goes blank again.

## Root cause

`@wolsok/fib-wasm-api` imports `instantiateStreaming` from `@assemblyscript/loader` 0.28.20. Its `package.json` has `"main": "./umd/index.js"` and an `exports` map with only the `import` / `require` conditions (no `"."`, no `default`, no `browser`). Native Federation 4.7.1 resolves the package through `main`, so the shared bundle it builds (`_assemblyscript_loader.<hash>.js`, live and in dev) is the UMD/CommonJS file wrapped by esbuild: it exports only `default`. The lazy chunk keeps `import { instantiateStreaming } from '@assemblyscript/loader'`, which the import map resolves to that bundle, and the module graph fails to link:

`SyntaxError: The requested module '…' does not provide an export named 'instantiateStreaming'`

So the route's `loadChildren` rejects and the content area stays empty. Checked on the live build: its `importmap.json` maps `@assemblyscript/loader` to `_assemblyscript_loader.X64T69vTT6.js`, which starts with the UMD wrapper and exports only `default`. The WebAssembly file itself (`/fib-wasm/optimized.wasm`) is served (200, `application/wasm`).

`check-import-map.mjs` (#3387) did not catch it: the specifier _is_ in the import map; only the names it exports are wrong.

## Non-goals

- No rewrite of the wasm-test lib (Akita store, `switchMapTo`, RxJS-heavy service): its modernisation is a separate topic.
- No change to `@assemblyscript/loader`'s version or to the AssemblyScript build of `fib-wasm`.
- No change to `tools/federation/workspace-federation.js` (its edit would redeploy every federated app; only the shell imports the package).

## Decisions

- **Skip `@assemblyscript/loader` in the shell's `federation.config.js`**, as `vega-embed` (#3387). The lazy wasm chunk then bundles the package itself; esbuild picks the ESM `import` condition (`index.js`), which has the named exports. Only `angular-examples` imports it, so the skip stays in its own config. Sharing it with a hand-written entry would keep a singleton nobody needs.
- **Extend the shell's production import map check to named exports.** Besides bare imports the import map cannot resolve, `check-import-map.mjs` also fails on a named import (`import { x } from 'pkg'`) of a shared package whose shared bundle does not export `x`. It lets esbuild bundle each inspected script with every resolvable bare import pointed at its shared bundle file (the bundle's own imports stay external) and collects esbuild's "No matching export" errors. This catches the whole class at build time (a CommonJS/UMD entry picked for a shared package), not just this page. esbuild is already a root devDependency, so the lockfile stays as it is. A bundle with `export *` from an external module cannot be judged and passes, as esbuild treats it.
- **E2E smoke test on the dev server** (`apps/angular-examples/e2e/webassembly-tests.spec.ts`), with the `page-diagnostics` fixture: opens `/webassemblyTests`, waits for the card title, runs "Calc fibonacci!" and "Fibonacci with memoize!" and sees each result line, and fails on a module load or link error in the page. Running a calculation proves the wasm module was instantiated, not just that the component rendered.
- **The typed `n` reaches the calculation** (found while building, request 2524): the form was never wired to the Akita store, so every run computed the default `n = 40`. The component hands the form's value to `WasmTestService.setFibN` before each calculation; the e2e types `n = 25` and `n = 30`, which also keeps the naive recursion fast in CI. Its own commit, so it can be dropped.
- **CLAUDE.md**: the Native Federation note on packages Native Federation cannot share correctly names this second case (a CommonJS/UMD entry picked through `main`) and the check that now catches it.

## Acceptance

1. On the dev server `/webassemblyTests` shows "Calc fibonacci with wasm compiled from Typescript!" and computing Fibonacci (plain and memoized) of the typed `n` shows "Result for <n> is: <fib(n)>", with no page error and no console error about the module (Chromium and Firefox e2e).
2. The production build of `angular-examples` passes `check-import-map.mjs`, its import map has no `@assemblyscript/loader` entry, and the page renders on that build served statically with no console error.
3. `check-import-map.mjs` fails (exit 1) on a build whose chunk imports a name its shared bundle does not export, naming specifier, name and importing script; it was red on `main`'s production build before the skip.
4. `tools:test` (the check's tests), `angular-examples` `lint`, `lint-templates`, `test` and the production `build` (budgets) pass.
5. The e2e test fails on `main` (blank page), so a blank page fails CI.

## Open questions

None.
