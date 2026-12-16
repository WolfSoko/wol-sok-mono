# #3434 spa-cdk-stack: nested index.html files are never uploaded without resolveFolderIndex

Found while building [#3198](https://github.com/WolfSoko/wol-sok-mono/issues/3198) (PR [#3433](https://github.com/WolfSoko/wol-sok-mono/pull/3433)).

## Problem

`SpaConstruct` (`libs/public/spa-cdk-stack/src/lib/spa/spa.construct.ts`) uploads the build output with `Source.asset(buildOutputPath, { exclude: ['index.html', …] })` and the root page with `exclude: ['**', '!index.html']`. CDK matches `exclude` with minimatch and `matchBase: true`, so a pattern without a `/` matches the file name at any depth: the main upload leaves out every `<folder>/index.html`, and the index upload, whose `**` already skips every folder, takes only the root one. Without `resolveFolderIndex` a nested `index.html` reaches the bucket only when a stack names it in `noCacheFiles` or `cacheOverrides`. The synth and the deploy succeed; the page fails only when someone opens it.

## Goal

Without `resolveFolderIndex`, every nested `<folder>/index.html` of `buildOutputPath` is uploaded, exactly once, with `no-cache`, like the root `index.html` and like the pages with `resolveFolderIndex`.

## Non-goals

- No change with `resolveFolderIndex: true` (#3198's behaviour: every page index once, no-cache; a page folder with a `.` fails the synth).
- No dot-folder check without `resolveFolderIndex`: without the viewer-request function nothing resolves `/blog/v1.2` to its `index.html` anyway, and the file is still reachable under its full path.
- No change to the viewer-request function, `notFoundPage`, `addExtraAssets` or the order of the deployments.
- The federated apps' stacks (`angular-examples-cdk`, `fourier-analysis-remote-cdk`, `shader-examples-remote-cdk`) need no change: their builds hold no nested `index.html` (only `src/index.html` each).

## Decisions

- **Nested `index.html` files get `no-cache`**, not the one-year `max-age`. An `index.html` keeps its name across releases, which is what `noCacheFiles` exists for; with a year's `max-age` a browser would keep a page's old release, and the bundles it names, for a year. CloudFront's copy is invalidated with every deployment either way. It is also the header `resolveFolderIndex` already gives them, so a stack's page headers do not change when it turns the option on.
- **The construct always finds the nested `index.html` files** by reading `buildOutputPath` (`folderIndexPages`, #3198's discovery: folders at any depth holding an `index.html`), following links as `Source.asset` copies them (CDK's default `SymlinkFollowMode.EXTERNAL`: a link pointing outside the build output, to a folder or to an `index.html`, is followed, one inside it is not; found in review, since the main upload drops every nested `index.html` a followed link brings in) and adds them to the `noCacheFiles` deployment, as `resolveFolderIndex` does today. `resolveFolderIndex` then only adds the dot-folder check on top. One code path for both cases; the files join the existing no-cache deployment (no new deployment), and a page a stack also lists in `noCacheFiles` collapses in the same set, so it is uploaded once.
- **The main upload keeps excluding `index.html` at any depth; the root exclude is not anchored.** The issue's direction was to anchor it (`/index.html`), but CDK's matcher has no root anchor: with `matchBase: true`, `/index.html` and `./index.html` match no file at all (checked against aws-cdk-lib 2.278's minimatch 11), and re-including `*/**/index.html` misses folders starting with `.` (`*` matches no dot name). Since every `index.html` is now uploaded no-cache by its own deployment (the root by the index deployment, the nested ones by the no-cache deployment), keeping all of them out of the one-year upload is the intended split, not a bug; a comment at the exclude says so.
- **A nested `index.html` a `cacheOverrides` glob also matches is uploaded twice, and the override's header wins**, as `resolveFolderIndex` documents already: the override deployments run after the no-cache one. Removing the page from the no-cache set would need the globs matched here as CDK matches them, for a case no consumer has.
- **A page folder whose name holds a glob character** (`*?[]{}`, say `[slug]/index.html`) now fails the synth with `onlyInclude`'s existing `Wildcards are only supported in the last segment` error, as it already does with `resolveFolderIndex`: such a page was silently missing before, a loud failure is better, and static builds do not emit such folders.
- **Released as a `fix`** of the published package (patch bump): files that were silently left out are now uploaded; nothing a stack set up changes otherwise.

## Acceptance

1. Without `resolveFolderIndex`, a synth of a build with `index.html`, `docs/index.html`, `blog/post/index.html` and a hashed asset uploads the asset alone with the one-year `max-age` (no `index.html` in that deployment), the root `index.html` with `no-cache`, and `docs/index.html` and `blog/post/index.html` with `no-cache`, each file exactly once (spa-cdk-stack spec on the deployed files; the spec "should leave the deployments of nested index.html files as they were without resolveFolderIndex" is replaced).
2. Without `resolveFolderIndex`, a nested `index.html` also listed in `noCacheFiles` is uploaded once, and a page folder with a `.` in its name synthesises and its `index.html` is uploaded `no-cache` (spa-cdk-stack spec).
3. With `resolveFolderIndex: true`, the existing specs of #3198 pass unchanged (every page index once, no-cache; a dotted page folder fails the synth).
4. The snapshot specs and the federated apps' stacks are unchanged: a build without nested `index.html` gives the same deployments as before (existing snapshot and cache-override specs pass unchanged).
5. The README of spa-cdk-stack and the doc comments of `SpaProps.noCacheFiles` / `resolveFolderIndex` describe how nested `index.html` files are uploaded; `npx nx affected -t lint,test,build,typecheck-specs` passes.

## Open questions

None.
