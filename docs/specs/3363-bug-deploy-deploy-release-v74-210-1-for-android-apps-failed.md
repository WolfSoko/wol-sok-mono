# Spec #3363: Deploy release v74.210.1 for android apps failed

Issue: [#3363](https://github.com/WolfSoko/wol-sok-mono/issues/3363). Related: [#2838](https://github.com/WolfSoko/wol-sok-mono/issues/2838), [#2946](https://github.com/WolfSoko/wol-sok-mono/issues/2946), [#3034](https://github.com/WolfSoko/wol-sok-mono/issues/3034), [#3206](https://github.com/WolfSoko/wol-sok-mono/issues/3206).

## Findings

- In [run 46918580179](https://github.com/WolfSoko/wol-sok-mono/actions/runs/46918580179)
  (release v74.210.1) the `android` leg failed in `bacteria-wars-android:deploy`.
  The Gradle build passed; then the first Play call, creating an edit
  (`POST …/applications/de.wolsok.bacteriawars/edits`), got
  `503 UNAVAILABLE` ("The service is currently unavailable.") from Google.
  Nothing reached Play, no `v74.210.1-android-deployed` tag was set, and the
  workflow opened this issue.
- It was transient: the next release, v74.210.2, deployed the app without error
  (`v74.210.2-android-deployed`, 2026-12-04), and that deploy carried everything
  since the previous Android tag. Nothing is left to ship by hand.
- The cause in the repo: every Firebase deploy runs its CLI through
  `tools/deploy/retry-once.ts` (#2838, #2946, #3034), which reruns a failed
  command once after 30 s. The Android deploy runs
  `tsx --tsconfig tools/tsconfig.tools.json ./tools/bacteria-game/deploy-android.ts`
  without it. So a single 503 from Google fails the release.

## Goal

A single transient error of a Google API (Play, Play Games, YouTube) or of
GitHub during `bacteria-wars-android:deploy` no longer fails the release's
`android` leg. The deploy runs once more after a pause, logs the failed attempt
as a `::warning::`, and fails only when the second attempt fails too.

## Non-goals

- No change to the retry helper itself (pause, attempt count, signals).
- No retry inside `deploy-android.ts` per HTTP call (see Decisions).
- No change to what the deploy ships (bundle, track, listing, tips, achievements,
  videos, GitHub release assets).
- No retry at workflow level (`deploy.yml`).

## Decisions

- **Retry the whole deploy command through the existing helper.** The deploy
  target's command becomes
  `tsx --tsconfig tools/tsconfig.tools.json tools/deploy/retry-once.ts tsx --tsconfig tools/tsconfig.tools.json ./tools/bacteria-game/deploy-android.ts`.
  The script is made to run again (its header and the app's README say so): a
  bundle on Play already skips the upload, the track update and the listing are
  set as a whole, `gh release upload --clobber` replaces the assets, the YouTube
  upload skips a video it finds by its hash tag, tips and achievements are
  created or updated. So the second run finishes what the first left behind. It
  also covers errors outside Play (the OAuth token, YouTube, `gh`), which a
  per-call retry would not. A real error (bad credentials, a refused listing)
  fails both attempts; it costs one more Gradle build (about a minute, mostly up
  to date) and the 30 s pause.
  Rejected: retrying 5xx/429 answers inside the script's `call` helper. It
  would be a second retry mechanism next to the shared one, and retrying
  non-idempotent calls one by one (a bundle upload or an edit commit that
  succeeded although Google answered 5xx) fails in ways the whole-run retry
  avoids, since a fresh run starts from a fresh edit.
- **The YouTube upload remembers its own uploads** (found in review): the
  channel's uploads playlist lists a new video only after a few minutes, so a
  retry 30 s after an attempt that uploaded a new promo video and failed later
  would not find it and upload it again. `YoutubeChannel` records the id of
  each upload in a file in the temp folder (`tools/youtube/recent-uploads.ts`,
  the last 50), and `videosByTag` looks those ids up through `videos.list`
  beside the playlist's, which answers at once; a video deleted meanwhile is
  not returned, so its file goes up again as before, and a recorded id of
  another channel (an upload with another token on the same machine) is left
  out by its `channelId`. A missing or damaged file reads as no uploads, and a
  file that cannot be written only logs a `::warning::`, since the upload
  itself succeeded. The module is a new input of the Android deploy. One gap
  stays: when YouTube stores a video but its answer to the upload is lost (a
  timeout or 5xx), no id is recorded and the retry uploads the file again; a
  duplicate costs one `videos.insert` and is deleted by hand.
- **The helper stays out of the deploy's inputs**, as #3206 decided for the
  Hosting deploys: it changes how the deploy runs, not what it ships.
  `tools/ci/deploy-inputs.test.mjs` today takes the first `tools/…ts` script of
  the deploy command, which would become the helper: the guard would then check
  the helper's imports and no longer `deploy-android.ts`'s. It takes the
  scripts the command names other than the helper, and expects exactly one.
- **The shape is guarded in `tools/deploy/deploy-targets.spec.ts`**, which
  already holds the Hosting deploys to the helper: the Android deploy's command
  is exactly the retried `deploy-android.ts` call, and runs no `nx`.
- **Release type `fix(bacteria-wars-android)`**: the app's `project.json`
  changes, which its `deploy` reads through `production`, so the release after
  the merge runs the Android deploy through the helper. That run is the live
  check.

## Acceptance

1. `bacteria-wars-android:deploy` runs
   `tsx --tsconfig tools/tsconfig.tools.json tools/deploy/retry-once.ts tsx --tsconfig tools/tsconfig.tools.json ./tools/bacteria-game/deploy-android.ts`;
   its inputs are unchanged.
2. `npx nx test tools-deploy` fails when the Android deploy's command is not
   that retried call or runs `nx`, and passes on the committed workspace.
3. `npx nx test tools` (`deploy-inputs.test.mjs`) still checks the imports of
   `deploy-android.ts`, not of the helper: it fails when an input of a module
   `deploy-android.ts` imports is missing, and passes on the committed
   workspace without the helper among the inputs.
4. The app's README ("Releases and Google Play") and CLAUDE.md ("Android App")
   say that the deploy reruns once after a failure.
5. `npx nx test tools` (`recent-uploads.test.mjs`) shows that an upload's id is
   read back by the next run, each id once, at most 50, that a missing or
   damaged file reads as none and that a file it cannot write is reported, not
   thrown; `channel-videos.test.mjs` shows that of the looked-up videos only
   the channel's own that play or will count, by their tags. `videosByTag`
   looks the recorded ids up beside the playlist's (no test: it calls the
   API).
6. The PR's CI run is green; after the merge the release's `android` leg runs
   the deploy through the helper and succeeds (or, on a transient error, shows
   the `::warning::` of the first attempt and the second succeeds).

## Open questions

None.
