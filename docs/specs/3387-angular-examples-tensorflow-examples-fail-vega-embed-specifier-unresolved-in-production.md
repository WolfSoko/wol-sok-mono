# angular-examples: tensorflow examples fail, 'vega-embed' unresolved ([#3387](https://github.com/WolfSoko/wol-sok-mono/issues/3387))

## Goal

Both tensorflow examples of the shell (`/tensorflowExamples/polynomialregression`
and `/tensorflowExamples/learnedDigits`) load and draw their charts again,
in production and on the dev server, with no console error. A shell build
that leaves a bare import its import map cannot resolve fails its
production `build`, so the next package with the same gap shows up in CI
and not on the live site.

## Cause

Reproduced on `main` with the production federation build: the chunks
`polynomial-regression.component-PHSXP4I2.js` (the live file name) and
`learned-digits.component-*.js` keep `import … from "vega-embed"`, while
neither `importmap.json` nor `remoteEntry.json` has a `vega-embed` entry. Of
every bare specifier in the build, it is the only one without one.

- `fromPackageJson()` puts `vega-embed` (a root dependency) in `shared`, and
  `ignoreUnusedDeps` keeps it there: Sheriff finds the import in
  `data-drawer.service.ts` and `draw-predictions.component.ts`. Every
  `shared` key is an esbuild external (`get-externals.js`), so the import
  stays bare.
- `bundle-shared.js` then builds a shared bundle only for packages whose
  entry point `getPackageInfo` resolves, and drops the rest without failing
  the build. For `vega-embed` 7.4.0 it finds none: its `package.json` has no
  `main` or `module`, and its `exports` uses the shorthand form
  `{ "types": …, "default": "./build/embed.js" }`. The resolver
  (`@softarc/native-federation` 4.7.1, `exports-resolver.js`) looks only for
  the subpath key `"."` and never treats a conditions object as the root
  export.
- So the import stays external, but no import map entry exists for it, and
  es-module-shims throws "Unable to resolve specifier 'vega-embed'".

`#3287` was the same symptom with another cause (`ignoreUnusedDeps` pruning a
secondary only a shared bundle imports).

## Non-goals

- No patch or upstream fix of Native Federation's exports resolver here. The
  shorthand `exports` form is valid Node, so it is an upstream bug; reporting
  it is a follow-up for the manager.
- No change to `tools/federation/workspace-federation.js`: that would
  redeploy every federated app, and only the shell imports `vega-embed`.
- No check of the remotes' builds (`fourier-analysis-remote`,
  `shader-examples-remote`, `bacteria-game-remote`). The check is written so
  a remote can use it, but wiring it into their builds is a follow-up.
- No change to the examples themselves (training, model, chart specs).

## Decisions

- **Skip `vega-embed` in the shell's `federation.config.js`.** Skipped, it is
  no external, and esbuild bundles it (with `vega` and `vega-lite`, which
  `ignoreUnusedDeps` already prunes from `shared`) into the lazy
  tensorflow chunks, where it belongs anyway: nothing else loads it, so
  sharing it gains nothing. The shell is the only app importing it, so the
  skip goes in its own config, with a comment naming the resolver gap, as
  `bacteria-game-remote` skips its `texts` entry. The workspace rule "a
  package skipped in one app is skipped in all" is about packages more than
  one app shares; CLAUDE.md gets a line for this case. Checked: with the
  skip, the production build has no unresolved bare import left.
  - Rejected: giving the shared entry an explicit `packageInfo` (entry
    point, version). It keeps a hand-written path and version in sync with
    the installed package for a package only one lazy route uses.
- **A build check for bare imports the import map cannot resolve**, as the
  regression test of this fix and a guard for the whole class.
  `tools/build-checks/unresolved-imports.mjs` follows every script of a
  federation dist from `index.html`'s scripts and every shared bundle,
  through relative static and dynamic imports, and collects each bare
  specifier that neither `importmap.json`'s `imports` nor `remoteEntry.json`'s
  `shared` names. It parses the scripts with esbuild (a root devDependency
  already), counting only ES imports: a regex took an `import "…"` inside a
  string of minified code (Angular's hint about
  `zone.js/plugins/task-tracking`) for an import, and a new parser
  dependency would change the lockfile, which marks every project affected
  and releases every app. esbuild finds the same imports in every script of
  the shell's build as `es-module-lexer`, the lexer es-module-shims uses. A
  specifier `<remote>/<module>` for a remote of the given manifest
  (`fourier-analysis-remote/Routes`) resolves through the remote's own
  `remoteEntry.json` at runtime and counts as resolved; the bare remote
  name, a `node:` specifier and a relative import of a missing script do
  not. The CLI `tools/build-checks/check-import-map.mjs <dist> [<manifest>]`
  prints each gap with the scripts that import it and exits 1; a dist it
  cannot judge (no `index.html`, `remoteEntry.json` or `importmap.json`, a
  missing or unparsable script, an unreadable manifest, or no script reached
  through a relative import) exits 2, like the other build checks. The
  shell's production `build` runs it after `check-lazy-shaders.mjs`, with
  the prod manifest.
  - Rejected: failing on Native Federation's "No meta data found for shared
    lib" warning in the build log. It is a log line, not the artefact, and
    would miss a gap with another cause (#3287).
- **An e2e test for the examples on the dev server**,
  `apps/angular-examples/e2e/tensorflow-examples.spec.ts`: the polynomial
  regression page draws its training data chart (`.vega-embed` visible), and
  each of the two pages loads with no error from loading a module
  ("Unable to resolve specifier", a failed dynamic import). It covers the dev build, which the production check
  does not see.

## Acceptance

1. On `https://angularexamples.wolsok.de`, after the deploy, the polynomial
   regression example draws its charts and the learned digits example loads,
   with no console error.
2. Locally, the production build of `angular-examples` has no unresolved
   bare import (`check-import-map.mjs` exits 0), and the dev server shows
   both examples without the error (the new e2e test passes).
3. `check-import-map.mjs` fails on `main`'s production build, naming
   `vega-embed` and both component chunks.
4. `tools` tests cover the check: a gap found, a specifier resolved by
   `importmap.json`, by `remoteEntry.json`'s `shared` and by a remote name,
   dynamic imports followed, and the exit code 2 cases.

## Open questions

None.
