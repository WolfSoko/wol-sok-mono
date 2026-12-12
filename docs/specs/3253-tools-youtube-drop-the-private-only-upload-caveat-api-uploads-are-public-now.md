# #3253 tools/youtube: drop the private-only upload caveat, API uploads are public now

Issue: [#3253](https://github.com/WolfSoko/wol-sok-mono/issues/3253), follow-up of [#3251](https://github.com/WolfSoko/wol-sok-mono/issues/3251) / [PR #3252](https://github.com/WolfSoko/wol-sok-mono/pull/3252).

## Goal

The docs and comments stop describing the YouTube API project as locked to private uploads and the hand upload in YouTube Studio as the way a promo video reaches Play. The Android deploy of 2026-11-25 ([run 45588238743](https://github.com/WolfSoko/wol-sok-mono/actions/runs/45588238743)) uploaded both Bacteria Wars Shorts as public and updated both Play listings, so an upload takes the privacy `store/promo-video/videos.json` asks for. The new wording names the audit state the owner confirmed: the project passed YouTube's API compliance audit.

## Non-goals

- No change to upload or deploy behaviour: `publishVideos`, `YoutubeChannel.upload` and `promoVideoLinks()` run as before.
- The private branch of `promoVideoLinks()` stays, as a fallback for a video that is private on the channel (an old API copy, a private entry of `videos.json` with a listing, or a lock YouTube puts back).
- The historical spec of #3251 (`docs/specs/3251-…`) stays as it was written: it records the state of its time.

## Decisions

- **Reword, don't delete, the fallback.** The private branch in `promoVideoLinks()` still does something useful when a listing's video is private, so its comment and the README describe it as the case it is (a private video keeps the listing's old one), no longer as the normal path. The log line it prints keeps telling the owner what to do then; its text stays, since it is behaviour (the issue's non-goal).
- **One place explains it.** `tools/youtube/README.md` holds the full explanation (the audit state, what an unaudited project would do, the hand-upload way out); the code comments and the Android README state the current behaviour in a sentence and point there.
- **Files.** The four the issue names, plus the comment on `ChannelVideo.privacy` in `tools/youtube/channel-videos.ts` (the issue's "comment on `ChannelVideo.privacy`" points at `youtube.ts`'s line 45, but that is `VideoMeta.privacy`, which describes nothing about the lock; the lock comment sits in `channel-videos.ts`):
  1. `tools/youtube/README.md`: the Caveats bullet "Unaudited projects upload private only" becomes a "Privacy" bullet: uploads take the requested privacy, with the confirmed audit state and the run that showed it; if uploads land private again, the deploy keeps the listing's video and the hand upload with the hash tag links it.
  2. `tools/youtube/youtube.ts`: the header's last paragraph says uploads take the requested privacy (audit state, see README); `publishVideos`' doc says a video already on the channel keeps its privacy, and a private one is left so (delete it in YouTube Studio for the next run to upload the file again).
  3. `tools/youtube/channel-videos.ts`: `ChannelVideo.privacy` reads "as YouTube reports it: `public`, `unlisted` or `private`".
  4. `apps/bacteria-wars-android/README.md`, "Promo video": the paragraph on unaudited uploads becomes one sentence on the fallback, pointing to `tools/youtube/README.md`.
  5. `tools/bacteria-game/deploy-android.ts`: the comment in `promoVideoLinks()`'s private branch says Play shows no private video, so the listing keeps its old one; see `tools/youtube/README.md`.
- **Release effect.** `deploy-android.ts`, `youtube.ts`, `channel-videos.ts` and the app's README are inputs of `bacteria-wars-android:deploy`, so the next release that runs after this change deploys the Android app again: a bundle with the new version to the closed track, the listing synced, no video uploaded again (each is on the channel by its hash tag). That is accepted; splitting the comment edits out to avoid it would leave the code comments wrong.

## Acceptance

1. No doc or comment in `tools/youtube/README.md`, `tools/youtube/youtube.ts`, `tools/youtube/channel-videos.ts`, `apps/bacteria-wars-android/README.md` and `tools/bacteria-game/deploy-android.ts` describes API uploads as private-only or the hand upload as the required path (`grep -n -i "unaudited\|private only\|private-only\|locked to private"` finds nothing there).
2. `tools/youtube/README.md` names the audit state the owner confirmed: the project passed the audit.
3. `promoVideoLinks()` keeps its private branch and its log line; the diff of the `.ts` files touches comments only (checked by a diff with comments stripped).
4. `npx nx run-many -p tools -t lint,test,typecheck-tools` and `npx nx format:check` pass.

## Open questions

None. The owner confirmed on 2026-12-12 that the `bacteria-wars` API project passed YouTube's API compliance audit; the wording names that.
