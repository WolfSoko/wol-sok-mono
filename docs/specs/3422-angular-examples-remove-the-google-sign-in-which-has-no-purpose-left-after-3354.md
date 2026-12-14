# #3422 Shader examples: save a signed-in user's shaders (keep the Google sign-in)

Issue #3422 proposed removing the shell's Google sign-in, which lost its only use when #3354 removed the dead shader saving. The owner's handover note for this ticket reverses that: **keep the sign-in and make the shader saving work.** This spec follows the note; the issue's own proposal (removing `LoginComponent`, the shell's `AuthModule.forRoot()` and privacy section 4) is dropped. The issue's extra acceptance from its comment (privacy section 3 names `firebase-heartbeat-database`) stays.

## Goal

In the shader examples (`feat-lazy-shader-examples`, shown in the shell `angular-examples` at `/shaderExamples`), a visitor signed in with Google can:

1. **Edit** a shader; the edit is saved in Cloud Firestore under their account and is there again after a reload or on another device.
2. **Reset** a default shader they changed back to the bundled default.
3. **Step back and forward** through a shader's saved steps (each saved edit is a step).
4. **Create** a new shader, or a **copy** of any shader.
5. **Delete** a shader they created or copied (default shaders cannot be deleted, only reset).

## Non-goals

- No sign-in on the standalone remote `shader-examples.wolsok.de`: it keeps no Firebase Authentication (the 76 kB budget issue of #3354). There the page works as today: edits stay in the tab.
- No renaming of shaders, no sharing between users, no public gallery.
- No migration of the Akita stores to Signals (separate refactor).
- No change to the default shaders' content.
- No account deletion feature; a visitor deletes their shaders one by one, or asks the owner by email (privacy section 9).

## Decisions

1. **Steps = saved versions of one shader** (undo/redo across reloads). Every edit saved after the typing pauses (the existing 2.5 s debounce) appends a step; stepping back shows the previous step's code, stepping forward the next one. Editing while on an earlier step drops the later steps (as undo/redo does). At most `MAX_STEPS = 50` steps per shader; the oldest goes first. _Reason:_ "stepped forward and backward through the implementation steps" of a shader the user edits; the default shaders carry no steps of their own (Firestore holds only `id`, `code`, `description`).
2. **Default shaders keep their order by numeric id, ascending** (`0` "Just pink!" first … `13`), followed by the user's own shaders in creation order. Today they sort by id as strings, descending (`9, 8, …, 13, 12, …`), which scrambles the examples that build on each other. _Reason:_ stepping through the examples in their intended order.
3. **Firestore layout:** `angularExamples/shaderExamples/users/{uid}/shaders/{shaderId}` with
   `{ description: string, steps: string[], step: number, defaultId: string | null, createdAt: number, updatedAt: number }`.
   A changed default is the document `default-<defaultId>` with `defaultId` set; reset deletes it. A new shader or copy gets a random id and `defaultId: null`; delete deletes it. The old per-user path `angularExamples/shaderExamples/{uid}` (written until about 2022, never read) stays unread and unwritable.
4. **Security rules live in the repo now** (`apps/angular-examples/firestore.rules`, `firebase.angular-examples.json`, Firestore only): `defaultShaders` readable by everyone, writable by nobody; `users/{uid}/shaders/{id}` readable and writable only by `uid`, with the shape above checked (`keys().hasOnly`, types, `steps.size() <= 50`, `0 <= step < steps.size()`, `description.size() <= 100`, `defaultId` null or a string, and `default-` ids carrying their `defaultId`); everything else closed. They are tested against the Firestore emulator (`angular-examples:test-emulator`, rules-test like `bacteria-game-remote`). The project `angularexamples-b69f4` had rules only in the console; deploying ours replaces them. Nothing else in the shell reads or writes this database (only the shader lib calls `DatabaseService`).
5. **Rules deploy with the release:** `angular-examples` gets a `deploy` target that runs `firebase --config=firebase.angular-examples.json --project=angularexamples-b69f4 deploy --only firestore:rules --non-interactive` through `tools/deploy/retry-once.ts`, with inputs only the rules file and the config, so the `non-cdk` leg of `deploy.yml` deploys them when they change. The site itself stays on CDK.
6. **The lib reaches the account through a port, not through `@wolsok/feat-api-auth`:** a new tiny lib `@wolsok/feat-api-account` (`libs/features/api/account`, tag `api`, since `feat-api-auth` (tag `api`) may only import `api` libs; no Firebase) exports `ACCOUNT` (an `InjectionToken<Account>`, `Account = { uid: Signal<string | null>; signIn(): Promise<void> }`). `feat-api-auth` exports `provideFirebaseAccount()` built on `AuthFacade`; the shell's `provideCore` provides it beside `AuthModule.forRoot()`. The shader lib injects `ACCOUNT` optionally: without it (the standalone remote) it offers no saving, so the remote neither loads Auth nor grows. Both apps share the lib through Native Federation, so the token is one instance in the shell.
7. **Signed out, in the shell:** edits and steps work in the tab; New, Copy and Delete show "Sign in to save your shaders" and start the sign-in. On sign-in the user's saved shaders replace the tab's edits; on sign-out the page shows the defaults again.
8. **Domain logic in pure functions** (`shader-steps.ts`: `recordStep`, `stepBack`, `stepForward`, `canStepBack`, `canStepForward`; `merge-shaders.ts`: defaults + user documents → shown list), tested on their own; the data service only maps documents and calls Firestore; the component only binds.
9. **Delete asks first** with a Material dialog ("Delete shader „…“?"); reset does not (it is the step history's start again and the default stays).

## Privacy policy (`apps/angular-examples/src/app/legal/privacy/privacy.component.html`)

- **Section 3:** add the `firebase-heartbeat-database` IndexedDB database (date and SDK version, written once a day whenever a Firebase service starts) and its throw-away check database; it stays as long as the shell starts Firestore.
- **Section 4:** the sign-in's purpose is saving shaders again.
- **Section 5:** signed in, the site stores your shaders under your account id in Cloud Firestore (description, code of up to 50 steps, timestamps) until you reset or delete them or ask for deletion by email; legal basis Art. 6 (1) (b) GDPR. Signed out, edits stay in the tab.
- **English summary** in step. New "Stand" date. `privacy.component.spec.ts` checks the new statements.
- The login button's tooltip says "Login to save your shaders".

## Acceptance

1. Signed in (shell), an edit is saved after the debounce and shows again after a reload (unit specs of the data service and store service with a fake `DatabaseService`; rules emulator test for the write).
2. Reset of a changed default deletes its user document and shows the default code; a default without changes offers no reset.
3. Step back/forward change the shown code and persist the current step; the buttons are disabled at either end; an edit after stepping back drops the later steps; more than 50 steps drop the oldest (pure specs).
4. New and Copy create a user shader (copy with "Copy of <description>" and the source's current code) that is shown after the defaults; Delete (after confirming) removes it; defaults offer no Delete.
5. Signed out: no write to Firestore; New/Copy/Delete start the sign-in. On sign-in after the page loaded the user's shaders appear; on sign-out the defaults return (spec with a fake `Account`).
6. The standalone remote provides no `ACCOUNT`, offers no saving, and starts no Firebase Authentication; its production build stays within its budgets.
7. Rules: anyone reads `defaultShaders`, nobody writes it; only the owner reads/writes `users/{uid}/shaders/*`; malformed documents are refused (emulator spec).
8. Privacy policy sections 3, 4, 5 and the English summary as above, checked by its spec.
9. Defaults are shown in numeric id order.
10. `test`, `lint`, `lint-templates`, `typecheck-specs` pass for the touched projects; `angular-examples` and `shader-examples-remote` build in production; `npx nx test tools` passes (deploy target and inputs checks).

## Open questions

- **Q1 (for the owner):** do "implementation steps" mean the saved versions of one shader (Decision 1, recommended), or stepping through the example shaders in order (Decision 2 covers that too)?
- **Q2:** Does the CI secret `FIREBASE_TOKEN` have access to `angularexamples-b69f4`? If not, the first `deploy` fails until the owner grants it; until then the rules can be deployed by hand with the same command (manual step).
