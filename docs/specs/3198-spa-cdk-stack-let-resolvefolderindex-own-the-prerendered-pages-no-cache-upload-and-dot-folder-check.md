# #3198 spa-cdk-stack: let resolveFolderIndex own the prerendered pages' no-cache upload and dot-folder check

Found by `/simplify` on PR [#3196](https://github.com/WolfSoko/wol-sok-mono/pull/3196) ([#3178](https://github.com/WolfSoko/wol-sok-mono/issues/3178)).

## Goal

With `resolveFolderIndex: true`, `SpaConstruct` (`libs/public/spa-cdk-stack`) itself

1. uploads every page index below the root (`<page>/index.html`, at any depth) with `no-cache`, like the root `index.html`, so no stack has to list its pages in `noCacheFiles` and none serves a stale page for a year after a release;
2. refuses at synth a page whose folder name holds a `.` (`blog/v1.2/index.html`), which the viewer-request function would never resolve (`servesFolderIndex`).

`portfolio-cdk` then only sets the flags: its `prerendered-pages.ts` goes.

## Non-goals

- No change to the viewer-request function or to `servesFolderIndex`'s rule.
- No change for stacks without `resolveFolderIndex` (the federated apps' stacks). Found while building: there the main upload's `exclude: ['index.html']` matches at any depth, so a nested `index.html` is not uploaded at all unless a stack names it in `noCacheFiles` or `cacheOverrides`. That stays as it is and went to the manager as a follow-up.
- `servesFolderIndex` stays exported: removing it from a published package would be a breaking change for nothing.
- No change to how `notFoundPage` is checked.

## Decisions

- **The construct finds the pages by reading `buildOutputPath`**, as the portfolio's `prerenderedPages` did (folders at any depth holding an `index.html`, links not followed), and adds `<page>/index.html` to the no-cache upload. A glob `**/index.html` cannot be used: `onlyInclude` refuses wildcards above the last segment, as re-including such a folder would upload its files twice.
- **The pages join the `noCacheFiles` deployment**, not one of their own: one deployment fewer, and a page a stack also lists in `noCacheFiles` collapses in the same set, so it is still uploaded once.
- **The check throws with the page's name**, before any deployment is created, so a wrong build fails the synth whole: `The page "blog/v1.2" has a "." in its folder name, so /blog/v1.2 would not be served from its index.html. Rename it.`
- **The page discovery lives in its own module** (`spa/folder-index-pages.ts`), a pure function of the build output with its own spec, so `spa.construct.ts` does not grow a file-system walk.
- **Released as a `feat`** of the published package (minor bump): a stack that sets `resolveFolderIndex` and serves dotted page folders now fails at synth, and its nested pages change from one-year to no-cache, which is the documented intent of the option.

## Acceptance

1. With `resolveFolderIndex: true`, a synth of a build with `index.html`, `career/index.html`, `blog/index.html`, `blog/post/index.html` and a hashed asset uploads the asset alone with the one-year max-age (no page index in that deployment), the root `index.html` no-cache and the three nested page indexes no-cache, each file once (spa-cdk-stack spec on the deployed files).
2. Without `resolveFolderIndex`, the deployments stay as before: the build output without any `index.html`, and the root `index.html` no-cache (spa-cdk-stack spec).
3. A page also listed in `noCacheFiles` is uploaded once (spa-cdk-stack spec).
4. With `resolveFolderIndex: true`, a build with `blog/v1.2/index.html` fails the synth naming `blog/v1.2`; without the option it synthesises (spa-cdk-stack spec).
5. `portfolio-cdk` passes no page to `noCacheFiles` and has no `prerendered-pages.ts`; its stack spec still finds one main upload, the root `index.html` and one no-cache deployment holding the pages (`npx nx test portfolio-cdk`).
6. A synth of the portfolio stack against the real portfolio build (`npx nx build portfolio`) lists every prerendered page's `index.html` in a no-cache deployment.
7. README of spa-cdk-stack and the portfolio line in `CLAUDE.md` describe the new behaviour; `npx nx affected -t lint,test,build,typecheck-specs` passes.

## Open questions

None.
