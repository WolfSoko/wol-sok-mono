# npm audit: fix the high findings in dompurify and tar ([#3364](https://github.com/WolfSoko/wol-sok-mono/issues/3364))

## Goal

`npm audit` no longer lists `dompurify`, without a semver-major bump of
any package. For `tar`, the record says why it stays and what would unblock it.

## Findings on `main` (2026-12-05)

`npm audit --package-lock-only`: 0 critical, 13 high, 68 moderate, 7 low.

- **dompurify** 3.4.17 (high, `<=3.4.18`; two `SAFE_FOR_TEMPLATES`
  bypasses, fixed in 3.5.0). Its only consumer is `mermaid`
  (`"dompurify": "^3.4.17"`), a production dependency that no app or lib
  imports; `tools/architecture/generate-diagrams.mjs` writes mermaid text and
  does not import the package. 3.5.1 is `latest` and inside mermaid's
  range, so a lockfile-only bump fixes it.
- **tar** 7.5.24 (20 advisories, 19 of them high; all fixed by `<8.0.0` except one, which needs
  `<8.0.2`).
  7.5.24 is the newest 7.x, so every fix is in tar 8, a semver-major
  (`engines.node >=22`; the repo runs Node 26). Every parent pins `^7` even
  in its newest release: `node-gyp` 13.1.0 (`^7.5.7`, already the version
  `overrides` forces), `firebase-tools` 15.38.1 (`^7.5.21`),
  `@mapbox/node-pre-gyp` 2.0.3 (`^7.4.0`).

The issue's claim that tar has a non-breaking fix is wrong.

## Decisions

- **dompurify: lockfile-only bump to 3.5.1** (`npm update dompurify`), no
  `package.json` change: mermaid's range already allows it.
- **tar: no change, in particular no `overrides` entry forcing tar 8.** A
  smoke test of tar 8.1.3 with the call shapes its consumers use:
  - `node-gyp` `install.js` pipes the downloaded Node headers into
    `tar.extract({ strip, cwd, filter, onwarn })` without a `file`. In tar 8
    that call no longer returns a stream: `pipeline` fails with
    `ERR_MISSING_ARGS`. node-gyp builds `re2` (and any native module without
    a prebuilt binary), so `npm ci` could break.
  - `@mapbox/node-pre-gyp` `package.js` calls `tar.create(opts, files, cb)`.
    tar 8 never calls the callback.
  - `firebase-tools` (`tar.create` with a promise) and `tar.extract` with a
    `file` still work.

  Forcing tar 8 would therefore break installs. Exposure of tar 7 here is
  low: it runs only in build tooling, on archives from nodejs.org, from the
  prebuilt-binary hosts that packages configure, and on archives
  firebase-tools builds itself. It never runs on user input in a deployed
  app.

- **New branch off `main`, nightshift draft PR
  [#3365](https://github.com/WolfSoko/wol-sok-mono/pull/3365) closed as superseded.**
  That PR holds the same one-entry lockfile change, but its base is weeks
  behind `main`. A fresh branch carries spec, plan and the bump in one PR.

## Non-goals

- The other 11 high findings (`@angular-devkit/build-angular`, firebase /
  `@grpc/grpc-js`, storybook / `webpack-dev-middleware`, `tmp`, `undici`):
  each needs a semver-major bump of a pinned dependency.
- Moderate and low findings.
- Removing `mermaid`, dompurify's only consumer: nothing in the workspace
  imports it, but dropping a production dependency is a change of its own,
  raised to the manager as a follow-up.
- Patching tar 7 locally (`patch-package`) or vendoring a fork.

## Acceptance

1. `npm audit --package-lock-only` lists no `dompurify` finding; high count
   13 → 12.
2. The lockfile diff touches only the `node_modules/dompurify` entry
   (version, resolved, integrity), and `package.json` is unchanged.
3. `npm ci` succeeds on the branch.
4. CI on the PR head is green (lint, test, build of affected projects).
5. The issue records why tar stays at 7.x and what unblocks it (a release of
   node-gyp, firebase-tools and node-pre-gyp on tar 8).

## Open questions

- Should the tar follow-up be tracked? Proposal: no new issue now. A
  `follow_up` to the manager names the trigger (node-gyp / firebase-tools on
  tar 8), and the routine's dependency updates pick it up then.
