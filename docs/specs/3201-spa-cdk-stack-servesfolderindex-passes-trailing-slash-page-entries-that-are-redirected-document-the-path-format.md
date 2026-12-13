# #3201 spa-cdk-stack: `servesFolderIndex` and trailing-slash paths

Issue: [#3201](https://github.com/WolfSoko/wol-sok-mono/issues/3201), found by CodeRabbit on [PR #3199](https://github.com/WolfSoko/wol-sok-mono/pull/3199).

## Goal

`servesFolderIndex(path)` (exported by `@wolsok/spa-cdk-stack`) answers whether a **page** at `path` is served from its folder index. Today `servesFolderIndex('/blog/v1.2/')` returns `true`, because the last segment after the trailing `/` is empty, while the page `/blog/v1.2` is never served from `blog/v1.2/index.html` (with `redirectTrailingSlash` the function answers `/blog/v1.2/` with a 301 to `/blog/v1.2`, which looks like a file). A caller that passes page entries with a trailing slash therefore gets no guard. Neither the README nor the doc comment says which path format the function takes.

## Non-goals

- No change to the deployed viewer-request function (`viewerRequestSource`).
- No change to `resolvableFolderIndexes` (it passes `/<page>` without a trailing slash already).
- No breaking change to the published API: same name, same signature.

## Decisions

1. **Strip trailing slashes before the check** rather than throw: `/blog/v1.2/` names the same page as `/blog/v1.2`, its canonical URL under `redirectTrailingSlash`, so it gets the same answer (`false`), and `/career/` stays `true`. Throwing would turn a guard into a crash for a format the function can understand; returning `false` for every trailing slash would wrongly reject `/career/`.
2. **`/` stays `true`**: stripping keeps the root as `/` (the root `index.html` is served as is).
3. **Document the format**: a URL path with a leading `/` (`/blog/v1.2`); a trailing `/` is ignored. In the doc comment and the README.
4. **Spec it against the deployed function**: for a trailing-slash path, the function with both options redirects; the redirect target, fed back into it, must resolve exactly when `servesFolderIndex` says so.

## Acceptance

- [ ] `servesFolderIndex('/blog/v1.2/')` is `false`, `servesFolderIndex('/career/')` is `true`, `servesFolderIndex('/')` is `true`.
- [ ] `viewer-request.spec.ts` checks the trailing-slash cases against the deployed function (redirect, then resolve).
- [ ] The doc comment and the README name the path format.
- [ ] `nx test spa-cdk-stack`, `lint`, `typecheck-specs` green.

## Open questions

None.
