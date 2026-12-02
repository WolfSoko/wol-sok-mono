# feat-shared constraint: also ban @firebase/* and firebase-admin

Issue: [#3262](https://github.com/WolfSoko/wol-sok-mono/issues/3262)

## Goal

No `feat-shared` lib (the engine `feat-shared-bacteria-engine`, `feat-shared-bacteria-art`, `feat-shared-reaction-diffusion-kernels`) can import a Firebase package without failing lint: besides `firebase` and `firebase/*`, the `feat-shared` tag constraint of `@nx/enforce-module-boundaries` in `.oxlintrc.json` also bans the SDK's own sub-packages (`@firebase/*`) and the Admin SDK (`firebase-admin`, `firebase-admin/*`).

## Non-goals

- No change to any other tag constraint in the first PR ([#3348](https://github.com/WolfSoko/wol-sok-mono/pull/3348)). The `feature:game-kit` constraint had the same gap (`firebase` and `firebase/*` only); the manager decided to close it in a second PR of this issue (see "Second step").
- No ban of `firebase-functions`: no `feat-shared` lib imports it today and the issue does not ask for it.
- No change to the engine's code: none of the three libs imports any of the new packages today (checked with `grep` over their folders).

## Decisions

1. **Ban `firebase-admin` and `firebase-admin/*` both.** `@nx/enforce-module-boundaries` matches each `bannedExternalImports` entry against the whole import path, as the existing `firebase` / `firebase/*` pair shows, so `firebase-admin` alone lets `firebase-admin/firestore` through.
2. **`@firebase/*` covers every sub-package.** The wildcard turns into a pattern over the import path, so `@firebase/firestore` and `@firebase/firestore/lite` both match.
3. **The config test names the new entries.** `BANNED_PACKAGES` in `tools/ci/feat-shared-bans.test.mjs` gains `@firebase/*`, `firebase-admin` and `firebase-admin/*`, so dropping one from the constraint fails `npx nx test tools`.
4. **CLAUDE.md names the Firebase packages.** The engine's description in "Cloud Functions (Bacteria Wars)" says the constraint bans "the Firebase packages"; it gains which ones (`firebase`, `@firebase/*`, `firebase-admin`), so nobody reads it as `firebase` only.

## Acceptance

- [ ] The `feat-shared` constraint in `.oxlintrc.json` bans `@firebase/*`, `firebase-admin` and `firebase-admin/*`.
- [ ] A scratch import of `@firebase/firestore`, of `firebase-admin` and of `firebase-admin/firestore` in the engine fails `npx nx lint feat-shared-bacteria-engine` on each import (checked by hand, file removed again).
- [ ] `npx nx test tools` passes with the new packages in the config test, and fails while the constraint lacks them (test first).
- [ ] `npx nx run-many -t lint` stays green.

## Second step: feature:game-kit

The `feature:game-kit` constraint (the game's rendering and sound libs, `feat-bacteria-rendering` and `feat-bacteria-sound`) bans `firebase`, `firebase/*`, `@angular/fire`, `@angular/fire/*` and `@ngrx/*`, but not `@firebase/*` or `firebase-admin`. It gains the same three entries, and the config test checks that the constraint bans every Firebase package (`FIREBASE_PACKAGES`, shared with the `feat-shared` list) and still applies to both libs. Neither lib imports them today.

Acceptance:

- [ ] The `feature:game-kit` constraint bans `@firebase/*`, `firebase-admin` and `firebase-admin/*`; `npx nx test tools` fails without them and passes with them.
- [ ] A scratch import of `@firebase/firestore`, `firebase-admin` and `firebase-admin/firestore` in `feat-bacteria-sound` fails `npx nx lint feat-bacteria-sound` on each (checked by hand, file removed again).
- [ ] `npx nx run-many -t lint` stays green.

## Open questions

None.
