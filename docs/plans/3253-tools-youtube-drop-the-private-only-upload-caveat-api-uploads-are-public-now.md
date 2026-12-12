# Plan #3253: drop the private-only YouTube upload caveat

Spec: `docs/specs/3253-tools-youtube-drop-the-private-only-upload-caveat-api-uploads-are-public-now.md`.

No behaviour changes, so no new test: the check is a grep for the old wording (acceptance 1) and a comment-stripped diff of the `.ts` files (acceptance 3), run before the commit and listed in the PR.

1. **YouTube tool docs**: `tools/youtube/README.md` (Caveats bullet → "Privacy" bullet with the confirmed audit state), `tools/youtube/youtube.ts` (header paragraph, `publishVideos` doc), `tools/youtube/channel-videos.ts` (`ChannelVideo.privacy` comment). Commit `docs(tools): youtube uploads take the requested privacy (#3253)`.
2. **Android side**: `apps/bacteria-wars-android/README.md` ("Promo video" paragraph → fallback sentence with a pointer), `tools/bacteria-game/deploy-android.ts` (comment in `promoVideoLinks()`'s private branch). Commit `docs(bacteria-wars-android): a private promo video is the fallback, not the rule (#3253)`.
3. **Spec and plan** (these two files). Commit `docs(tools): spec and plan for #3253`.
4. **Checks** before each commit: `npx nx format:write`; `npx nx run-many -p tools -t lint,test,typecheck-tools`; the grep of acceptance 1; `git diff main -- '*.ts'` reviewed for comment-only hunks.
5. **PR** to `main` with `Closes #3253`, the acceptance results, then review by a fresh subagent and the merge request.
