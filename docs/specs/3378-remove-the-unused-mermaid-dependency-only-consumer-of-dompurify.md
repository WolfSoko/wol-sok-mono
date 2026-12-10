# Remove the unused mermaid dependency ([#3378](https://github.com/WolfSoko/wol-sok-mono/issues/3378))

## Goal

`mermaid` leaves the root `package.json`, and with it `dompurify` (and every
other package only mermaid pulls in) leaves `package-lock.json`, so future
dompurify advisories no longer reach this tree.

## Findings on `main` (2026-12-10, after [#3425](https://github.com/WolfSoko/wol-sok-mono/pull/3425))

[#3425](https://github.com/WolfSoko/wol-sok-mono/pull/3425) moved
`rollapolla-analog` and `pacetrainer` to Analog 3.1.0 and dropped
`@analogjs/content`, the root `marked` packages and `prismjs`. The runtime
check below runs against that setup.

- `package.json` lists `"mermaid": "12.3.0"` under `dependencies`. It came in
  with the first analogjs test (commit `9800cd3f`).
- Runtime check (step 1 of the issue): nothing loads mermaid.
  - No `import`, `import('mermaid')`, `require` or string specifier
    `'mermaid'` in `apps/`, `libs/` or `tools/`.
  - No `withMarkdownRenderer`, `loadMermaid` or `provideContent` anywhere in
    `apps/` or `libs/`, and neither app has a `src/content` folder.
  - Both apps' `vite.config.ts` call `analog()` without content options, and
    `tools/vite/firebase-ssr-nitro.mts` only wires Nitro's Firebase preset.
    `@analogjs/platform`'s own marked setup only turns a `mermaid` code fence
    into `<pre class="mermaid">`; nothing in `@analogjs/*` imports the package.
  - `tools/architecture/generate-diagrams.mjs` and `docs/architecture/README.md`
    hold mermaid _text_ (fenced code blocks GitHub renders); neither loads the
    package.
- In the lockfile, `mermaid` is the only package that names `dompurify`
  (as a dependency, peer or optional dependency).
- No source imports a package that only mermaid brings in (`d3`, `dayjs`,
  `katex`, `cytoscape`, `stylis`, `roughjs`, `chevrotain`, `khroma`, `elkjs`,
  `es-toolkit`, `@iconify/*`, …), so nothing relies on them as phantom
  dependencies. Its nested `marked` 16 goes with it; `firebase-tools` keeps
  its own.

## Decisions

- **Uninstall with npm** (`npm uninstall mermaid`), not by editing the
  lockfile: npm prunes exactly the packages no one else needs and leaves the
  other resolutions untouched.
- **No replacement**: nothing renders mermaid at runtime, so nothing needs a
  substitute. Should a later change want mermaid rendering (say Analog
  content pages with diagrams), it adds the package back together with the code that uses it.
- **Release of every app is accepted**: any `package.json`/lockfile change
  makes all projects affected, so the merge redeploys every app. The bundles
  do not change, since no app imports mermaid.

## Non-goals

- Changing the diagram text `tools/architecture/generate-diagrams.mjs` writes.
- The Analog 3 migration ([#3250](https://github.com/WolfSoko/wol-sok-mono/issues/3250)), already on `main`.
- Other `npm audit` findings.

## Acceptance

1. `mermaid` and `dompurify` are gone from `package.json` and
   `package-lock.json`.
2. No import, dynamic import or renderer option that loads mermaid is left in
   the repo (`git grep` for `mermaid` finds only changelogs, docs, the
   diagram generator's text and this spec and plan).
3. The lockfile diff only removes entries (no version of a remaining package
   changes); a remaining package that only mermaid needed in production may
   gain `"dev": true`.
4. `npm ci` succeeds; lint, test and build of the affected projects are green
   in CI on the PR head.

## Open questions

None.
