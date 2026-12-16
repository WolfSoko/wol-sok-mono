# Spec #3431: fix the high `@grpc/grpc-js` advisories by moving to Firebase 13

Issue: [#3431](https://github.com/WolfSoko/wol-sok-mono/issues/3431)

## Goal

The production dependency tree no longer holds a `@grpc/grpc-js` with a high advisory. Today `npm audit` reports `node_modules/@grpc/grpc-js` at 1.9.16 (GHSA-m9gg-hp2v-232j high, GHSA-f596-whhp-79r4 low, both fixed in 1.13.6). It belongs to `@firebase/firestore@4.17.2` from `firebase@12.19.0`, which pins `@grpc/grpc-js` to `~1.9.0`. `@firebase/firestore@4.21.0`, shipped with `firebase@13.5.0`, depends on `~1.14.7`.

The owner accepted the Firebase 12 → 13 upgrade on the issue ("Firebase update is acceptable").

## State on `main`

- `firebase` is pinned to `12.19.0` in the root `package.json` and in the `package.json` of `apps/rollapolla-analog`, `libs/features/lazy/bacteria-game`, `libs/shared/analytics` and `libs/shared/firebase-emulator`.
- `@angular/fire` is pinned to `22.0.0-rc.0` (root, `apps/rollapolla-analog`, `libs/features/api/auth`, `libs/features/lazy/bacteria-game`, `libs/shared/data-access`). Its peer range is `firebase: ^12.18.0`, so it does not accept Firebase 13. `@angular/fire@22.0.0` (stable, 2026-12-08) accepts `^12.18.0 || ^13.0.0`.
- `@firebase/rules-unit-testing@6.0.0` already asks for `firebase: ^13.0.0`, so `npm ls` reports `firebase` as `invalid` today. The root `.npmrc` sets `legacy-peer-deps=true`, which is why that install went through.
- The other three `@grpc/grpc-js` copies (under `google-gax`, `@google-cloud/firestore`, `@google-cloud/pubsub`) are already 1.14.5 and unaffected.
- `libs/shared/data-access` has its own `package-lock.json`, which Renovate keeps in step with its `package.json`. It also pins `@angular/fire@22.0.0-rc.0` and `firebase@12.19.0`.
- Firebase SDK imports: `firebase/app`, `firebase/auth`, `firebase/firestore`, `firebase/firestore/lite`, `firebase/analytics`, `firebase/remote-config`, `firebase/database` and `@firebase/rules-unit-testing` (rules tests of `angular-examples` and `bacteria-game-remote`, `libs/shared/firebase-emulator`).

## Non-goals

- The other high, moderate and low `npm audit` findings (dev tooling: webpack-dev-middleware, storybook, terser, http-proxy-middleware).
- `firebase-admin`, `firebase-functions`, `firebase-tools` and the Cloud Functions' own dependencies: their `@grpc/grpc-js` copies are not affected.
- An npm `overrides` entry for `@grpc/grpc-js`: the upgrade removes the need for one, and forcing 1.14 under `~1.9.0` was the option the owner did not pick.
- Dropping `legacy-peer-deps=true` from `.npmrc`.
- Adopting new Firebase 13 features.

## Decisions

### D1: `firebase` 13.5.1, pinned exactly

13.5.1 is the newest release and the first patch on 13.5.0, the minor that moved Firestore to `@grpc/grpc-js ~1.14.7`. The repo pins exact versions everywhere (Renovate bumps them), so every `package.json` that names `firebase` gets `13.5.1`. Every copy moves together, because `CLAUDE.md` requires the shell and the remotes to share each singleton at one version (`federation-shared-singletons:test`).

### D2: `@angular/fire` 22.0.0-rc.0 → 22.0.0 in the same PR

The release candidate's peer range excludes Firebase 13. Leaving it would keep an invalid peer that `legacy-peer-deps` hides, the same problem `rules-unit-testing` has today. It would also break a deploy: RollaPolla's function `package.json` names both packages, and its `predeploy` install (and CI's `check-function-install`) runs with `--legacy-peer-deps=false`, so the peer conflict fails with `ERESOLVE`. The stable 22.0.0 accepts both majors and is the release the rc led to. It moves in every `package.json` that names it.

### D3: No application code changes expected

The Firebase 13.0.0 breaking changes all sit in AI Logic (`TemplateGenerativeModel`, `VertexAIBackend`, `Part`, `ChatSession`), which the repo does not import. The 13.x notes for the modules we use list fixes and additions. Two behaviour notes were checked:

- Analytics 13.4.0 loads `gtag` through a Trusted Types policy (`firebase-js-sdk-policy`). No app sends a `require-trusted-types-for` CSP, so nothing has to allow it.
- Auth 13.5.0: `signOut()` rejects with `auth/internal-error` while IndexedDB stays blocked, and Auth keeps the user signed in. Two callers here assume it resolves:
  - The game's `FirebaseGameAccount.deleteAccount` signs out after the functions deleted the account (CodeRabbit on #3477). The rejection skipped `return outcome`, so the player read `failed`, and the deleted account kept playing, so its writes could recreate the data just erased. The sign-out now has its own `catch`: it logs the error, ends the game's session locally (player `null`, so the storage holds back every write, profile and owner cleared) and returns the deletion's outcome. The next guest comes once Auth signs out after all. A spec covers it. The menu's own "Sign out" already reports a failure through `SignIn`.
  - The admin's `AdminAccessService.signOut` (`libs/features/lazy/bacteria-wars-admin`) would leave the owner on the admin pages without a message. It was left out of #3477 and fixed in a follow-up PR of this issue, as the manager decided: `signOut()` resolves `false` on a refusal and logs it. The shell then shows a short error and stays (the error goes once the access changes), and the gate's account switch opens no popup and shows the same error.

If lint, typecheck or a test fails on the new types, the fix goes in this PR. If a fix needs more than a type adjustment, that is an open question for the manager.

### D3a: Share the two rxjs internals `@angular/fire` 22.0.0 imports (found while building)

`@angular/fire` 22.0.0 (the rc did not) builds its microtask scheduler from `rxjs/internal/scheduler/AsapAction` and `rxjs/internal/scheduler/AsapScheduler`, and its current canary does the same. rxjs exports those files only through its wildcard `./internal/*`, so Native Federation builds no bundle for them, while esbuild keeps every subpath of the shared `rxjs` external. The production build of `shader-examples-remote` (and of the shell) therefore failed in `check-import-map.mjs`: the import map could not resolve the two imports of the `@angular/fire` shared bundle.

`tools/federation/workspace-federation.js` shares both files by name, with `includeSecondaries: { keepAll: true }`, since `ignoreUnusedDeps` drops a shared entry that only a shared bundle imports (as with `@angular/animations/browser`, #3287). Native Federation builds all shared packages in one esbuild run, so the two small bundles import the same `@nf-internal` chunks as the `rxjs` bundle: there is one copy of rxjs's classes. Alternatives rejected:

- `includeSecondaries: { resolveGlob: true }` on `rxjs` would build a bundle for every file below `rxjs/internal`.
- Skipping `@angular/fire` does not help, since esbuild keeps the `rxjs` subpaths external all the same.
- Staying on the rc keeps the peer conflict D2 describes.

`check-import-map.mjs` in each federated app's production build is the regression guard.

### D4: Regenerate the lockfiles with npm, nothing by hand

The root lockfile comes from `npm install` after the `package.json` edits. `libs/shared/data-access/package-lock.json` comes from `npm install --package-lock-only --force` and then `npm update firebase --package-lock-only --force` in its folder. `--force` is needed because, without it, npm stops with `ERESOLVE` on a conflict unrelated to this change: the lib pins its peer `@angular/core` to `22.3.0`, while the newest `@angular/common` 22.3.3, which npm picks for `@angular/fire`'s peer, wants `@angular/core` 22.3.3. `--legacy-peer-deps` is no alternative, since it drops every peer from that lockfile. The second call moves the lockfile's `firebase` (a peer of `@angular/fire`) to 13.5.1 too, so no lockfile in the repo still lists `@grpc/grpc-js` 1.9.16. A one-off node script (not committed) compares the root lockfile's `packages` map before and after: the changes should be limited to the Firebase packages, `@angular/fire` and their dependencies (`@grpc/grpc-js`, `@grpc/proto-loader`, `protobufjs` and similar).

### D5: Release impact is intended

The lockfile change affects every project that imports a Firebase package, and `release-affected.mjs` deploys those whose `deploy` inputs it touches (the shell, the game site, RollaPolla). That redeploy is what this PR is for: it ships the fixed `@grpc/grpc-js` to production.

## Acceptance

1. `npm audit --omit=dev --json` lists no `@grpc/grpc-js` advisory, and `npm ls @grpc/grpc-js --all` lists no version below 1.13.6.
2. `npm ls firebase @angular/fire @firebase/rules-unit-testing` reports no `invalid` and no `ERR`.
3. Every `package.json` that names `firebase` says `13.5.1`, and every one that names `@angular/fire` says `22.0.0`. The `data-access` lockfile matches its `package.json`.
4. The lockfile diff (D4) holds only Firebase, `@angular/fire` and their transitive dependencies.
5. `npx nx affected -t lint,lint-templates,typecheck,typecheck-specs,test,build` passes locally, and the PR's CI run passes. CI also runs `test-emulator` (Firestore rules tests with `@firebase/rules-unit-testing`), `e2e-ci` and `federation-shared-singletons:test` on the affected apps.
6. `npm audit` no longer reports `firebase` with `fixAvailable … isSemVerMajor: true`.

## Open questions

None.
