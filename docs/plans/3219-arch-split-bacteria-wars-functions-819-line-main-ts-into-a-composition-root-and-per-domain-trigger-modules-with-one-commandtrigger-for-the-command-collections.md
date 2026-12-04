# Plan: split bacteria-wars-functions' main.ts (#3219)

Spec: `docs/specs/3219-arch-split-bacteria-wars-functions-819-line-main-ts-into-a-composition-root-and-per-domain-trigger-modules-with-one-commandtrigger-for-the-command-collections.md`.

Branch `3219-split-functions-main` off `main`. Checks before each commit:
`npx nx format:write`, `npx nx run-many -p bacteria-wars-functions -t lint,test,typecheck-specs`.

1. **Pin the endpoints first.** `apps/bacteria-wars-functions/src/main.spec.ts`:
   add "keep every export's endpoint" (`Object.entries(functions)` mapped to
   `__endpoint`, `toMatchSnapshot()`), run it on the unchanged `main.ts` to
   write `__snapshots__/main.spec.ts.snap`. Also build the app on `main` and
   dump each export's `__endpoint` of `dist/.../main.js` to a scratch file
   for the before/after comparison. Commit with spec and plan:
   `test(bacteria-wars-functions): pin the exported functions' endpoints`.
2. **`commandTrigger`, test first.** `src/triggers/command-trigger.spec.ts`
   (no data → `run` not called; writer `authId` / `undefined` when
   unauthenticated; `<label> refused` logged on `ok: false`, nothing on
   `ok: true`; `logEvery` logs every result as `<label>`; a throw reaches
   the caller; `__endpoint.eventTrigger.retry` false), then
   `src/triggers/command-trigger.ts`. Commit:
   `refactor(bacteria-wars-functions): add commandTrigger for the command collections`.
3. **Runtime and trigger modules.** `src/runtime.ts` (setup side effects at
   its top, then the runtime and shared helpers moved from `main.ts`
   unchanged); `src/triggers/{replays,boards,erasure,play-games,social,admin,relay,gallery,site}.ts`
   with the triggers moved unchanged, the four command triggers through
   `commandTrigger`; `main.ts` reduced to the setup import and
   `export * from` lines. The endpoint snapshot must pass unchanged; the
   `main.spec.ts` mocks keep their module paths. Update doc comments that
   name `main.ts` (`package-json.spec.ts`, `error-reports.ts`,
   `run-command-document.ts`). Commit:
   `refactor(bacteria-wars-functions): split main.ts into a runtime and per-domain trigger modules`.
4. **Docs.** CLAUDE.md "Cloud Functions": name `runtime.ts`,
   `src/triggers/` and `commandTrigger` where it names `main.ts` for setup,
   exports or command triggers. Commit:
   `docs(bacteria-wars-functions): point CLAUDE.md at the trigger modules`.
   (Scope check: `docs` type with the project scope.)
5. **Verify.** `npx nx build bacteria-wars-functions`, dump the endpoints
   again and diff against step 1's dump (must be identical);
   `npx nx run bacteria-wars-functions:test-emulator` if Java and the
   emulator are available, else note it for CI; `wc -l main.ts` < 60;
   `grep -rn "authType === 'unauthenticated'" src` finds only
   `command-trigger.ts`.

History: after review, `/simplify` moved the setup's side effects from the
top of `runtime.ts` into `setup.ts` (`main.ts`' first import), and the
runtime's single-user items into the one trigger module using each.
