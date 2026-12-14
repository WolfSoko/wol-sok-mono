# Spec #3423: CI runs the deploy's strict install on the built SSR server folders

## Goal

A pull request that brings a peer conflict into the built server
`package.json` of `rollapolla-analog` or `pacetrainer` fails a PR check with
npm's `ERESOLVE`, instead of passing every check and failing only the
release's deploy leg (as marked 18 against `@analogjs/content` 2.9 did,
#3157, #3249).

## Why CI misses it today

Both apps deploy their Nitro function from
`dist/apps/<app>/analog/server`, whose `package.json` Nitro generates at
build time. The Firebase `predeploy` in `firebase.rollapolla-analog.json` and
`firebase.pacetrainer.json` runs

```
rm -rf $RESOURCE_DIR/node_modules
npm --prefix $RESOURCE_DIR install --omit dev --legacy-peer-deps=false
```

with `RESOURCE_DIR` set to that folder. CI builds both apps but never
deploys, so that install never runs before the release. Each app's
`firebase-deploy.spec.ts` only checks that the flag is in the config, not
that the install succeeds.

## Non-goals

- Running the rest of the deploy (Firebase CLI, Cloud Build's `npm ci`) in CI.
- Changing the predeploy commands themselves or the Nitro build.
- `bacteria-wars-functions` (its predeploy in
  `firebase.bacteria-game-remote.json` installs the same way, on a
  hand-written `package.json`): out of the issue's scope, see open
  question 1.

## Decisions

1. **One Nx target per app, `check-function-install`**, in
   `apps/rollapolla-analog/project.json` and `apps/pacetrainer/project.json`,
   `dependsOn: ["build"]`, running
   `tsx --tsconfig tools/tsconfig.tools.json tools/deploy/check-function-install.ts firebase.<app>.json`.
   A target of the app (not a step of `ci-cd.yml`) so `nx affected` runs it
   only when the app is affected, on the Nx Cloud worker that has the app's
   build output, and anyone can run it locally.
2. **The check runs the predeploy commands it reads from the Firebase
   config, verbatim** (issue question 2): for every `functions` entry with a
   `predeploy`, it copies `source` (without `node_modules`) into a fresh
   temporary folder and runs each command there through the shell, from the
   workspace root, with `RESOURCE_DIR` set to the copy and `PROJECT_DIR` to
   the workspace root, as the Firebase CLI does. The environment is the
   task's own, which inside `nx` carries `npm_config_legacy_peer_deps=true`
   exactly as the deploy does. There is no second copy of the command to
   drift, and the Firebase config is an input of the target. The copy keeps
   the build output untouched (the install would otherwise leave a
   `node_modules` and a `package-lock.json` in the cached `dist` folder that
   the deploy then installs over), and starting without `node_modules` skips
   Nitro's traced folder with its `.nitro` symlinks, over which npm 11 fails
   with an unrelated `fsTop` error. The temporary folder is removed
   afterwards, also when a command fails (a run cancelled mid-install, by
   Ctrl-C or a cancelled job, can leave it in the OS temp folder: `tsx`'s
   wrapper process ends the script while the install still blocks); the check
   exits with the failing command's code (128 + the signal's number for a
   command killed by a signal, named in the message) and prints which command
   of which config failed.
3. **Where it runs** (issue question 1): in every CI run (pull requests and
   `main`) when the app is affected, through `ci-cd.yml`'s
   `nx affected -t=…` list, and in `stop-after` of `.nx/ci-config.yaml`,
   which `tools/ci/nx-cloud-workers.test.mjs` keeps equal to that list. Not
   always: an unaffected app's built `package.json` cannot have changed. A
   dependency bump in the root `package.json`/lockfile makes the apps
   affected whose package graph reaches the bumped package, which is the
   case the issue names.
4. **Cached**, with inputs `production`, `^production`, the app's
   `firebase.<app>.json`, `.nvmrc` (which picks Node and with it npm, in CI
   and in `deploy.yml`) and the check's own files in `tools/deploy/`. The
   install has no lockfile, so npm still resolves the dependencies and peers
   of the pinned packages against the registry, and a cached green result can
   go stale there. That is accepted: the deploy's own inputs are the same
   (plus `.firebaserc`), so every release that redeploys an app comes after a
   PR whose change missed this cache; what is left is registry drift between
   that PR and the release, which no setting of the cache removes. About
   30–80 s per app uncached.
5. **Guard spec** in `tools-deploy`: every project whose `deploy` target
   passes a root `firebase.<x>.json` with a `functions` predeploy running
   `npm … install` has a `check-function-install` target that runs the check
   on that same config and depends on `build`, unless it is listed as an
   exemption with its reason (`bacteria-wars-functions`, see open
   question 1). A new SSR function config then cannot ship without the
   check. `tools-deploy:test` already takes `apps/*/project.json` and
   `firebase.*.json` as inputs (#3107), so a change to either reruns it.
6. **The logic is a small module with a spec**: reading the predeploy jobs
   from a config (`function-predeploy.ts`) is pure and spec'd; the runner
   (copy, run, clean up) is spec'd with a fixture config whose commands are
   plain shell (`test -f "$RESOURCE_DIR/package.json"`, `exit 3`), no
   network. The CLI file only parses its argument and sets the exit code.

## Consequences

- Editing the two `project.json` files makes both apps affected for the
  next release, so both redeploy once with no change of their own.
- Each affected CI run spends about 30 s more per app on a worker.

## Acceptance

1. `npx nx run rollapolla-analog:check-function-install` and
   `npx nx run pacetrainer:check-function-install` pass on this branch.
2. With a peer conflict put into the built server `package.json` (e.g.
   `marked` 18 next to `@analogjs/content` 2.9.8), the target fails and its
   output shows npm's `ERESOLVE` (checked by hand, recorded in the PR).
3. The commands the check runs are the `predeploy` entries of the app's
   Firebase config, unchanged (spec of `function-predeploy.ts`), with
   `RESOURCE_DIR` pointing at a copy of the config's `source`.
4. The check leaves `dist/apps/<app>/analog/server` as the build wrote it
   (no `node_modules` or `package-lock.json` added).
5. `check-function-install` is in `ci-cd.yml`'s `nx affected -t` list and in
   `stop-after`; `npx nx test tools` stays green.
6. The guard spec fails when a function config with an `npm install`
   predeploy has no check target and no exemption.
7. `CLAUDE.md`'s predeploy bullet names the check.

## Open questions

1. Wire `bacteria-wars-functions` too (its `predeploy` in
   `firebase.bacteria-game-remote.json` is the same strict install)?
   **Decided (draft approval, 2026-12-14): no.** #3423 names only
   `rollapolla-analog` and `pacetrainer`; the guard lists it as an exemption
   with that reason, and wiring it later is one target plus removing the
   exemption.
