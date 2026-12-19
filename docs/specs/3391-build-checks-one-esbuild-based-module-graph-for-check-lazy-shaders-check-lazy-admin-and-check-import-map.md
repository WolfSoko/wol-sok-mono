# Spec: Build checks: one esbuild-based module graph for check-lazy-shaders, check-lazy-admin and check-import-map ([#3391](https://github.com/WolfSoko/wol-sok-mono/issues/3391))

## Goal

Every build check that follows the imports of a built dist reads them from
one module graph, parsed by esbuild in a single build, so an import-looking
text inside a string literal of minified code never counts as an import and
the checks cannot disagree on the same dist.

## Today

- `tools/build-checks/eager-sources.mjs` finds imports with two regexes
  (`STATIC_IMPORT`, `DYNAMIC_IMPORT`) and walks them in `importedScripts`
  (`eagerScripts` on top of it); `relativeImports(code)` lists a script's
  local imports with the same regexes. Users:
  `tools/angular-examples/check-lazy-shaders.mjs`,
  `tools/bacteria-game/check-lazy-admin.mjs`,
  `tools/bacteria-game/check-stable-chunks.mjs` (also `relativeImports`) and
  `tools/bacteria-game/check-light-legal-pages.mjs`.
- `tools/build-checks/unresolved-imports.mjs` (#3387) has its own esbuild
  traversal (`moduleGraph`, `inspectScript`): one esbuild build per script,
  every import external, shared bundles loaded in a namespace of their own
  to catch a named import the bundle does not export (#3346).
- The regexes match `import"x"` inside a string literal. Seen in the shell's
  build: Angular's hint text about `"zone.js/plugins/task-tracking"`. A
  relative specifier inside such a string would be followed, and the check
  would read a script the page never loads, or crash on a missing file.

## Decisions

1. **One graph in `eager-sources.mjs`.** `moduleGraph(dist, entries,
   { shared })` runs one esbuild build with every entry as an entry point.
   A plugin resolves each relative specifier (`./`, `../`) against the
   importing script, and each bare specifier `shared` maps (the
   `sharedBundles(dist)` map) to its bundle's file; esbuild loads those in
   a namespace of its own and so walks the whole reachable graph itself.
   Everything else stays external. The graph records for each reached
   script its ES imports (static, re-export, `import()` with a string
   literal) as `{ specifier, dynamic, script }`, `script` being the dist
   file it resolves to, or none for an external one. Reason: the issue
   measured one build over all entries about 4× faster than one per script
   (0.9 s vs 3.4 s for 188 scripts), and a parser sees strings and comments
   as what they are. The issue names `eager-sources.mjs` as its home; the
   file keeps the source-map reading beside it.
2. **The walks run on the graph, not on the files.**
   `graph.reachedStatically(entries, { followShared, crossMainBoundary })`
   is today's `importedScripts`: static imports and re-exports of local
   scripts, the shared bundles only with `followShared`, the `import()`s of
   `main-*.js` only with `crossMainBoundary`. `graph.relativeImports(script)`
   is today's `relativeImports`, static first, then dynamic.
   `eagerScripts(dist, options)` stays as the shortcut that builds the graph
   from `index.html`'s scripts and the extra entries. Both become `async`
   (esbuild's `build` is), and so do the checks' exported functions.
3. **All five users move to the graph, and the regexes go.** Acceptance 1
   asks for the regex parsing to be gone; `check-stable-chunks.mjs` and
   `check-light-legal-pages.mjs` use it too, so they move as well instead of
   keeping a second parser alive. Each check builds one graph and walks it
   as often as it needs: the shaders check from `index.html`'s scripts plus
   the shaders bundle, `check-stable-chunks.mjs` over every top-level script
   (it asks which of them imports `main`), `check-light-legal-pages.mjs`
   over the scripts with a source map.
4. **`unresolved-imports.mjs` keeps only its judgement.** `importMapGaps`
   builds the graph from `index.html`'s scripts, the shared bundles and the
   exposed modules and judges the bare specifiers of every script reached
   through relative imports, static or dynamic. Its own `moduleGraph` and
   `inspectScript` go.
5. **Missing names come from the same build.** Since shared bundles are
   loaded, esbuild reports `No matching export in "<bundle>" for import
   "<name>"` with the importing script as its location; the graph maps the
   two files back to the specifier and records `{ specifier, name }` on the
   importer. `missingExports` keeps reporting bare specifiers only, as
   today. A shared bundle's own imports are now followed too where the map
   resolves them (`@nf-internal/chunk-*`), so a bundle that re-exports `*`
   from another shared bundle is judged by that bundle's names instead of
   counting as exporting every name. Re-exports from an external module
   still count as exporting everything.
6. **What the graph cannot judge exits 2.** Any other esbuild error (a parse
   error) throws a `BuildCheckError` naming the script; so does an entry or
   an import of a local or shared script missing from the dist, naming its
   importer. A computed `import("./" + k)` names nothing: esbuild turns it
   into a glob over the script's own folder (each script is loaded with its
   folder as `resolveDir`, or esbuild would search the working directory),
   and every file it finds there loads as empty, as `inspectScript` did.
   Today the lazy checks would follow a relative import inside a string and
   crash with `ENOENT`; now such text is no import at all.

## Non-goals

- Changing what any check forbids or reports beyond dropping false imports
  from string literals.
- Wiring `check-import-map.mjs` into more builds (#3388).
- Parsing `index.html` differently: its `<script src>` regex reads HTML,
  not imports, and stays.

## Acceptance

1. `check-lazy-shaders.mjs`, `check-lazy-admin.mjs`, `check-import-map.mjs`,
   and also `check-stable-chunks.mjs` and `check-light-legal-pages.mjs`,
   take their imports from the shared graph; `STATIC_IMPORT`,
   `DYNAMIC_IMPORT`, `importedScripts`' file walk, `relativeImports(code)`
   and `unresolved-imports.mjs`' own traversal are gone.
2. A fixture whose script holds an import-looking string literal
   (`"import\"./chunk-X.js\""`, and one naming a bare specifier the map
   resolves) does not count it as an import: `eagerScripts` leaves the
   named script out, `relativeImports` does not list it, and no check
   reads a script missing from the dist.
3. The existing check tests stay green (`npx nx test tools`), adapted only
   to the `async` functions and the removed `relativeImports(code)`.
4. Each check's result on the current production builds of
   `angular-examples`, `bacteria-game-remote`, `fourier-analysis-remote`
   and `shader-examples-remote` is unchanged: the same exit code and the
   same output (inspected or reported scripts), compared with the output on
   `main` for the same dist. Accepted exception (request 2972): imports the
   regex missed now count. Its identifier class had no `\`, so the shell's
   `@angular/fire` bundles' `import{\u0275…}from"@angular/fire"` went
   unseen, and `check-lazy-shaders.mjs` lists 131 scripts instead of 128 (its
   verdict and exit code unchanged); a spec case covers escaped names.

## Open questions

None.
