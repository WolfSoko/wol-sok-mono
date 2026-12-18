# #3494 Renovate: package-lock.json artifact update fails with EALLOWREMOTE on #3255

## Goal

Renovate regenerates `package-lock.json` for its npm updates again, so the
non-major group PR #3255 (and every later npm update) gets a lockfile instead
of an "Artifact update problem" comment.

## Cause

Neither this repo's `.npmrc` (only `legacy-peer-deps=true`) nor the
self-hosted Renovate config (`WolfSoko/nx-renovate-self-hosted`:
`.github/renovate.config.js`, `nxMonorepo.json`, the workflow's env) sets
`allow-remote`. The refusal comes from the npm version Renovate installs:

- The repo pins no npm version (no `engines.npm`, no `packageManager`), so
  Renovate's containerbase installs the latest npm. The run of 2026-12-18
  (nx-renovate-self-hosted run 50275957764, image
  `ghcr.io/renovatebot/renovate:45`) resolved the lockfile's constraint
  `>=7` to npm 12.2.3 (`install-tool npm 12.2.3`) and failed in
  `npm install --package-lock-only --no-audit --ignore-scripts`. Tools are
  installed on demand there, so a `constraints.npm` takes effect.
- npm 12 changed the default of `allow-remote` from `all` to `none`.
- npm 12 has an open bug (npm/cli#9800): `npm install --package-lock-only`
  (what Renovate runs) fails with `EALLOWREMOTE` on a plain
  `registry.npmjs.org` tarball when the package declares
  `bundleDependencies`. Its ideal-tree step extracts the tarball by URL, which
  npm classifies as `remote`, and only the reify path exempts registry
  tarballs. `aws-cdk-lib` declares `bundleDependencies`, and #3255 bumps it
  (2.278.0 → 2.279.0), which matches the refused URL.
- Developers and CI use npm 11 (11.19 with Node 24; the same bug report has
  npm 11.19 and 11.21 working), where the default is `all` and the bug does
  not exist.

The warning `Unknown env config "store"` comes from an environment variable
of Renovate's container (`npm_config_store`, a pnpm setting), set by neither
repo; it is only a warning and does not cause the failure.

## Non-goals

- The Gradle wrapper update of #3255 (#3292, PR #3492).
- Moving the workspace itself to npm 12.
- Silencing the `store` warning (Renovate's container, harmless).
- A change in `WolfSoko/nx-renovate-self-hosted`: the fix belongs to this
  repo, whose lockfile it is.

## Decisions

1. **Pin Renovate's npm to the repo's major: `"constraints": { "npm": "<12" }`
   in `.github/renovate.json`.** The lockfile is then written by the same npm
   major that installs it locally and in CI, so it cannot drift in format
   either, and npm 12's stricter default stays untouched for whoever runs it.
   Rejected: `allow-remote=all` in `.npmrc` (works, but switches off npm 12's
   guard for everyone, not only for Renovate); `engines.npm` or
   `packageManager` in the root `package.json` (a root `package.json` change
   keeps Nx's verdict in `release-affected.mjs` and redeploys every app);
   setting `npm_config_allow_remote` in the self-hosted config (loosens the
   guard for every repo Renovate serves and leaves this repo's lockfile
   written by another npm major).
2. **A test keeps the pin:** `tools/ci/renovate-npm.test.mjs` (run by
   `npx nx test tools`) fails when `constraints.npm` is not `<12`, so it
   cannot admit npm 12 unnoticed; it names npm/cli#9800. Once npm fixes
   the bug and the workspace moves to npm 12, the pin and the test change
   together.

## Acceptance

1. The cause is named on #3494 (this section "Cause", as a comment).
2. `.github/renovate.json` holds `constraints.npm` `<12` (npm 11 yes,
   npm 12 no); `npx nx test tools` passes and fails without the pin.
3. After the merge, Renovate's next run on #3255 regenerates
   `package-lock.json` without an "Artifact update problem" comment about
   npm (checked on #3255 after the next scheduled run, 04:00 UTC).

## Open questions

None.
