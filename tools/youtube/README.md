# YouTube uploads

`youtube.ts` puts videos on the wolfsoko-org YouTube channel, each file once:
a video carries the SHA-256 of its file as a tag, so a run finds what is on
the channel already. The channel's uploads playlist lists a new video only
after a few minutes, so each upload's id is also kept in a file in the temp
folder (`recent-uploads.ts`, the last 50), which the next run on the same
machine looks up too: the deploy's retry after 30 s (#3363) does not upload a
file twice. The Bacteria Wars deploy
(`tools/bacteria-game/deploy-android.ts`) uploads its promo videos with it.

## One-time setup

YouTube has no service accounts: the API acts as the channel owner, through an
OAuth refresh token.

1. **API.** The YouTube Data API v3 is enabled in the GCP project
   `bacteria-wars`.
2. **OAuth consent screen** (Google Auth Platform → Branding / Audience in that
   project): user type **External**, publishing status **In production**. An
   app left in _Testing_ gets refresh tokens that expire after seven days.
   Don't list the YouTube scopes under data access; `youtube-auth.ts` asks for
   them at login (`youtube.upload`, `youtube.readonly`).
3. **OAuth client:** Clients → Create client → **Desktop app**. Its client id
   and secret go into the repository secrets `YOUTUBE_OAUTH_CLIENT_ID` and
   `YOUTUBE_OAUTH_CLIENT_SECRET`.
4. **Refresh token**, signed in as the owner of the wolfsoko-org channel:

   ```bash
   YOUTUBE_OAUTH_CLIENT_ID=... YOUTUBE_OAUTH_CLIENT_SECRET=... \
     npx tsx tools/youtube/youtube-auth.ts --start --state-file /tmp/yt-state
   ```

   Open the printed URL, pick the **wolfsoko-org** channel on the account
   chooser (the token is bound to it) and allow the access. The browser then
   fails to load `http://127.0.0.1:8765/...`; copy that address:

   ```bash
   YOUTUBE_OAUTH_CLIENT_ID=... YOUTUBE_OAUTH_CLIENT_SECRET=... \
     npx tsx tools/youtube/youtube-auth.ts --finish --state-file /tmp/yt-state \
       --redirect-url '<address from the browser>' --out /tmp/yt-refresh-token
   gh secret set YOUTUBE_OAUTH_REFRESH_TOKEN < /tmp/yt-refresh-token && rm /tmp/yt-refresh-token
   ```

## Caveats

- **Privacy.** The project passed YouTube's API compliance audit, so an
  upload takes the requested privacy (the Android deploy of 2026-11-25,
  [run 45588238743](https://github.com/WolfSoko/wol-sok-mono/actions/runs/45588238743),
  uploaded both Shorts as public); a video already on the channel keeps its
  privacy. Without the audit, YouTube would keep every API upload _private_,
  which YouTube Studio cannot lift. Play shows a promo video only when it is
  public or unlisted, so where the video for a listing is private on the
  channel (a private entry of `videos.json`, a copy locked before the audit,
  or a lock YouTube puts back), the Android deploy keeps the listing's current
  promo video and logs the file's hash tag (`sha256:…`). Make the video public
  in YouTube Studio where it allows that; where it does not, upload the file by
  hand as public with that tag among its tags, after deleting the private
  copy. Either way the next run finds the video by the tag and links it from
  the listing.
- **Quota.** `videos.insert` has a bucket of 100 calls a day; the lookups
  draw on the shared 10 000 units.
- **Revoking:** myaccount.google.com/permissions → remove the app, then mint
  a new token.
