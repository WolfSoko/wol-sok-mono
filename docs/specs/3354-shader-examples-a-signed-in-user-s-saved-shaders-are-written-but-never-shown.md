# #3354 Shader examples: remove the dead shader saving

Follow-up of #3254 (request 2208, correction in request 2210).

## Goal

The shader examples (`feat-lazy-shader-examples`, shown in the shell `angular-examples` and on `shader-examples.wolsok.de`) carry a "save your edited shaders" feature that does nothing, in both directions:

- **Read:** `ShaderCodeDataService.streamShaders` combines the default shaders with `of([])` instead of `userShaders$`, and `userShaders$` is built once, with the uid of construction time (before sign-in, so `angularExamples/shaderExamples/undefined`).
- **Write:** `ShaderExamplesService` calls `ShaderCodeService.update(shader, code)` without `permanent`, which defaults to `false`, so `ShaderCodeDataService.updateShader` never runs.

Yet the page shows an "Auto saving" spinner 2.5 s after every edit, and the shell's sign-in button promises "Please login to safe your edited shaders." The code goes, so the page no longer promises what it does not do, and no code path can write shader data under a uid.

## Decision: remove, not revive

- **Nothing to keep.** Saving has written nothing since at least 2022 and read nothing back for as long; no visitor relies on it.
- **Reviving costs more than the demo is worth.** It needs Firestore security rules for `angularExamples/shaderExamples/{uid}` (the project `angularexamples-b69f4` has no rules or Firebase config in this repo, so they could neither be reviewed nor deployed with the change), a uid-reactive read, conflict handling between devices, and new personal data in the privacy policy (sections 4 and 5).
- **Less personal data.** Removing the write path makes "no shader data is written under a uid" true by construction, not by an accident of a default parameter.

## What changes

1. `ShaderCodeDataService` only reads the default shaders (`/angularExamples/shaderExamples/defaultShaders`). `AuthFacade`, `userShaders$`, the merge with user shaders and `updateShader` go; the service no longer depends on `@wolsok/feat-api-auth`.
2. `ShaderCodeService.update(shader, code)` updates the store only; the `permanent` flag and the async signature go.
3. `ShaderExamplesService` keeps the 2.5 s debounce and `distinctUntilChanged` before it applies an edit (the shader recompiles once the typing pauses, not on every key), but drops the `savingShader` state; `ShaderExampleState.savingShader`, `ShaderExamplesUIQuery.savingShader` and the "Auto saving" spinner in `shader-examples.component.html` go.
4. The unused `shaders-def.ts` (an interface nothing imports) goes.
5. `shader-examples-remote` no longer provides `AuthModule.forRoot()`: the standalone remote has no sign-in, and it provided Firebase Auth only for the lib's `AuthFacade`. Kept, it was dead and, once the lib stopped importing `@wolsok/feat-api-auth`, Native Federation's `ignoreUnusedDeps` stopped sharing it and bundled the auth stack into the remote's `bootstrap` chunk (6.5 → 76 kB, over the `allScript` budget). Its `Angulartics2Module.forRoot()` goes too: only the auth lib's `AuthenticationService` injected `Angulartics2`. `environment.type.ts` takes `DataAccessOptions` from `@wolsok/shared-data-access`, so the remote no longer depends on the auth lib at all.
6. The shell's sign-in button (`login.component.html`) loses the tooltip's promise; its tooltip says "Login" (see Decided questions for the sign-in itself).
7. The privacy policy (`apps/angular-examples/src/app/legal/privacy/privacy.component.html`): section 4 no longer says the sign-in is meant for saving shaders; section 5 and the English summary say the site stores no edited shaders (edits stay in the tab), as a fact, not "today". `privacy.component.spec.ts` checks it.
8. wolsok.de's privacy policy (`apps/portfolio/src/app/privacy/privacy.component.html`), which covers `shader-examples.wolsok.de`: the "Shader-Beispiele" paragraph and `privacy-experiments-en` drop Firebase Authentication and its sign-in store (the standalone remote starts no Auth after item 5), say the site has no sign-in, bound how long an edit stays in the tab, and name what Firebase still keeps in the browser: the daily heartbeat entry in IndexedDB (`firebase-heartbeat-database`, date and SDK version) with its throw-away check database, which `@firebase/app` writes whenever a Firebase service starts and which Firestore does not send; new "Stand" date. Its `privacy.component.spec.ts` checks it.

## Existing documents

The write path has been dead since at least 2022 (no caller passes `permanent`), and nothing read from `angularExamples/shaderExamples/<uid>`; documents from before that, if any, are not reachable by any code after this change. Deleting them is optional cleanup for the owner, not a blocker for the merge: a manual step on the work item (Firestore of `angularexamples-b69f4`: every collection under `angularExamples/shaderExamples` other than `defaultShaders`), likely to find nothing. The policy needs no change for them, since no code can read or extend them.

## Non-goals

- No change to `@wolsok/shared-data-access` (`Repo.queryFirst`, `addDoc`, `updateDoc` lose their only caller but stay a generic repo API).
- No migration of the shader stores from Akita to Signals.
- No change to the default shaders or to how they load.
- No removal of the Google sign-in in this PR (see Decided questions).

## Acceptance

1. No source in `libs/features/lazy/shader-examples` writes to Firestore or names a uid: `ShaderCodeDataService` has no write method and does not inject `AuthFacade`.
2. `ShaderCodeDataService.streamShaders` emits the default shaders and shares one subscription (unit spec with a fake `DatabaseService`). The issue's case "sign-in after the page loaded" no longer applies: the lib reads no sign-in state, and the spec checks that only `defaultShaders` is asked for; with no sign-in state read, signing in cannot change that.
3. An edit in the code editor reaches the shader store after the debounce, once per distinct code, and nothing else is called (unit spec of `ShaderExamplesService` with fake timers).
4. The page shows no "Auto saving" indicator (no `savingShader` in state, query or template).
5. The sign-in button's tooltip no longer mentions shaders.
6. wolsok.de's privacy policy names no Firebase Authentication for `shader-examples.wolsok.de` any more. The shell's privacy policy's section 4 does not tie the sign-in to shaders, section 5 and the English summary say edited shaders stay in the tab and nothing is written to the database; `privacy.component.spec.ts` checks it.
7. `feat-lazy-shader-examples`, `angular-examples` and `portfolio` pass `test`, `lint`, `lint-templates` and `typecheck-specs`; `shader-examples-remote` and `angular-examples` build in production.

## Decided questions

- **The sign-in has no purpose left** (request 2506). Saving shaders was its only stated use; after this change, signing in does nothing a visitor can see, yet Firebase Authentication starts on every visit (a hidden Google frame in Safari and on mobile) and the GA user id is sent once signed in. Decided: the sign-in stays in this PR, only its tooltip changes; its removal from the shell (`LoginComponent`, the shell's `AuthModule.forRoot()`, the policy's section 4) is #3422 (follow-up request 2507). `shader-examples-remote`'s `AuthModule.forRoot()` is removed in this PR (item 5), since the standalone remote has no sign-in.

## Open questions

None.
