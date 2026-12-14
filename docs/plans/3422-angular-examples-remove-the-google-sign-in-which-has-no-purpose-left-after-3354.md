# Plan #3422: save a signed-in user's shaders

Spec: `docs/specs/3422-angular-examples-remove-the-google-sign-in-which-has-no-purpose-left-after-3354.md`. Branch `claude/epic-allen-ai62e3` off `main`, one PR. Each task: test first, then code, `npx nx format:write` and `npx nx affected -t lint,lint-templates` before its commit.

1. **Account port** — new lib `libs/shared/account` (`@wolsok/shared-account`, tag `shared`, buildable with `ng-packagr-lite` per L1128): `Account`, `ACCOUNT`. `feat-api-auth`: `provideFirebaseAccount()` from `AuthFacade` (spec: uid follows the facade's profile, `signIn` calls `AuthenticationService.signIn`). Register the selector-free lib in `tsconfig.base.json`, root lint lists, federation shared check if needed.
   Commit `feat(shared-account): an account port for features that save per user`.
2. **Shell provides it** — `CoreModule` adds `provideFirebaseAccount()`; `core.module.spec.ts` checks `ACCOUNT`. Login tooltip "Login to save your shaders".
   Commit `feat(angular-examples): provide the signed-in account to the shader examples`.
3. **Pure step logic** — `shader-steps.ts` (`recordStep`, `stepBack`, `stepForward`, `canStepBack`, `canStepForward`, `MAX_STEPS`) and `merge-shaders.ts` (defaults by numeric id, overrides, own shaders by `createdAt`) with specs.
   Commit `feat(feat-lazy-shader-examples): steps and merge of saved shaders`.
4. **Data access** — `ShaderCodeDataService`: defaults stream as before; `userShaders(uid)`, `save(uid, doc)`, `remove(uid, id)` on `users/{uid}/shaders` (extend `Repo` in `shared-data-access` with `setDoc(id, data)`/`deleteDoc(id)` if missing, with specs). Model `ShaderCode` gains `steps`, `step`, `defaultId`, `isDefault`, `canReset`.
   Commit `feat(feat-lazy-shader-examples): read and write a user's shaders`.
5. **Store service** — `ShaderCodeService` switches on `ACCOUNT.uid` (optional inject): merged stream when signed in, defaults otherwise; `edit`, `stepBack`, `stepForward`, `reset`, `create`, `copy`, `remove`; writes only with a uid; New/Copy/Delete without uid call `signIn()`. Specs with a fake account incl. sign-in after load and sign-out.
   Commit `feat(feat-lazy-shader-examples): save, step, reset, copy and delete shaders`.
6. **UI** — per-tile toolbar under the editor (Material icon buttons with tooltips: previous step, next step, reset, copy, delete), "New shader" button in the options card, delete confirm dialog (`MatDialog`), all hidden where no `ACCOUNT` is provided (remote). Component specs.
   Commit `feat(feat-lazy-shader-examples): shader toolbar for steps, reset, copy and delete`.
7. **Rules** — `apps/angular-examples/firestore.rules`, `firebase.angular-examples.json` (Firestore only, emulator ports of its own), `rules-test/firestore-rules.emulator.ts` with `rulesTestEnvironment` and a `test-emulator` target; `deploy` target through `retry-once.ts` with inputs the two files; update whatever `tools` checks require (`deploy-inputs`, `deploy-targets.spec.ts`, workers' emulator step, `.firebaserc`).
   Commit `feat(angular-examples): firestore rules for saved shaders, deployed with the release`.
8. **Privacy** — sections 3, 4, 5, English summary, "Stand", spec. Portfolio's text for `shader-examples.wolsok.de` stays (no sign-in there).
   Commit `docs(angular-examples): privacy policy for saved shaders and the heartbeat database`.
9. **Docs** — CLAUDE.md Native Federation/Firebase notes for the new rules deploy and the account port; spec and plan.
   Commit `docs(angular-examples): spec and plan for #3422`.
10. **Verify** — `npx nx affected -t test,lint,lint-templates,typecheck-specs`, `angular-examples:test-emulator`, production builds of `angular-examples` and `shader-examples-remote`, `npx nx test tools`; run the shell with the Firestore/Auth emulators and click through edit, reload, step, reset, new, copy, delete.
