# Plan: retry a failed Android deploy once (#3363)

Spec: [docs/specs/3363-bug-deploy-deploy-release-v74-210-1-for-android-apps-failed.md](../specs/3363-bug-deploy-deploy-release-v74-210-1-for-android-apps-failed.md).

1. **Keep the inputs guard on the deploy script, not the helper.**
   Files: `tools/ci/deploy-inputs.test.mjs`.
   Collect every `tools/…ts` script the Android deploy command names, drop the
   retry helper (`tools/deploy/retry-once.ts`), and assert exactly one remains.
   Check: `node --test tools/ci/deploy-inputs.test.mjs` green on the current
   command, and green again once task 3 wraps it (the helper's imports are not
   asked for).

2. **Spec first: the Android deploy is retried and runs no nested Nx.**
   Files: `tools/deploy/deploy-targets.spec.ts`.
   Test first: a `describe('the Android deploy')` expects its command to be
   exactly the retried `deploy-android.ts` call and to contain no `nx`.
   Check: `npx nx test tools-deploy` red.

3. **Route the deploy through the helper.**
   Files: `apps/bacteria-wars-android/project.json`.
   Wrap the command as the spec's acceptance 1 says; inputs unchanged.
   Check: `npx nx test tools-deploy` green, `node --test tools/ci/deploy-inputs.test.mjs tools/ci/target-inputs.test.mjs` green.
   Commit (tasks 1-3): `fix(bacteria-wars-android): retry a failed deploy once`.

4. **Docs.** `apps/bacteria-wars-android/README.md` ("Releases and Google
   Play") and CLAUDE.md ("Android App", and the sentence on which deploys run
   through the helper) name the retry.
   Commit: `docs(bacteria-wars-android): the deploy reruns once after a failure`.

5. **Review fix: the YouTube upload finds its own recent uploads.**
   Files: `tools/youtube/recent-uploads.ts`, `tools/youtube/recent-uploads.test.mjs`,
   `tools/youtube/youtube.ts`, `apps/bacteria-wars-android/project.json` (input).
   Test first: the ledger reads back recorded ids (each once, last 50) and
   reads a missing or damaged file as none. `videosByTag` looks up the
   playlist's ids and the recorded ones; `upload` records its id.
   Commit: `fix(bacteria-wars-android): a retried deploy does not upload a promo video twice`.

6. **Review fixes, rounds 2 and 3.** `recordUpload` reports a file it cannot
   write; the choice of the channel's own videos moves into the pure
   `tools/youtube/channel-videos.ts` (`ownVideosByTag`, tested by
   `channel-videos.test.mjs`), which drops videos of another channel; both
   modules are inputs of the deploy.

Before each commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`.
