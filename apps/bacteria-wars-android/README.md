# Bacteria Wars for Android

The Android app of the bacteria game. It is a
[Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity)
(TWA): a thin native shell that opens https://bacteria-wars.wolsok.de in
Chrome, fullscreen and without any browser UI. The game itself is the PWA
`bacteria-game-remote`, so every web deploy updates the app as well; only
changes to this folder need a new app release. Offline play, saves, sound and
haptics work as in the installed PWA.

What the shell adds:

- launcher icon (adaptive, with a monochrome layer for themed icons) and a
  splash screen, both drawn by `tools/bacteria-game/generate-icons.ts`
  (`npx nx run bacteria-game-remote:icons`)
- immersive mode, matching `"display": "fullscreen"` of the web manifest
- links to bacteria-wars.wolsok.de open in the app
- a WebView fallback for devices without a TWA-capable browser
- the Firebase app `de.wolsok.bacteriawars` of the game's project
  `bacteria-wars` (`app/google-services.json`, the `google-services` Gradle
  plugin and Firebase Analytics): Analytics counts the app's installs and
  opens, and the Android OAuth client Play Games Services asks for lives on
  that app. The manifest drops the advertising id permission Analytics
  brings along and turns its advertising id collection off: the app itself
  serves no ads (the web game's ads run in Chrome, without the
  Android advertising id), and the app's Play declaration says so. AdMob still
  asks for an `app-ads.txt` at the listing's developer website: the game site
  and wolsok.de both serve it (`apps/bacteria-game-remote/src/app-ads.txt`,
  `apps/portfolio/public/app-ads.txt`, #3078) for AdMob's verification. The Firebase file
  holds no secret: the API key identifies the project and ships in every
  build, so restrict it in the Cloud console rather than hide it. Download
  it again from the Firebase console (Project settings → Your apps) after
  adding a signing key there.
- crash reports of the app's own code (Play Games, Play Billing, the
  launcher) through Firebase Crashlytics (the `com.google.firebase.crashlytics`
  Gradle plugin and `firebase-crashlytics` from the BoM, #3382), in the Firebase
  console of `bacteria-wars`; the game inside Chrome reports to Sentry. It sets
  no user id. Play's Data safety form must declare crash logs and diagnostics,
  and the game's privacy policy (section 6) names it
- Google Play Billing for tips, see below
- the Play Games Services SDK (`play-services-games-v2`), started by
  `BacteriaWarsApplication`: on every launch it signs the player in to Play
  Games against the project named by `com.google.android.gms.games.APP_ID`
  in the manifest, silently, since the app's own activity has handed over to
  Chrome before the SDK could show its welcome popup. It puts the game into
  the player's Play Games library, and the launcher hands the sign-in to the
  game (next point). Gradle fills
  the id from the `project_number` of `app/google-services.json`, since the
  game project sits on the game's Cloud project; the deploy reads the same
  number for the achievements.
- the Play Games sign-in in the game (#3175): the launcher,
  `PlayGamesLauncherActivity` (a `LauncherActivity` that holds Chrome back
  for at most 3 s), asks Play Games for a one-time server auth code for the
  Cloud project's web OAuth client (`default_web_client_id`, which the
  `google-services` plugin takes from `google-services.json`) and opens the
  game with it in the fragment, `#play-games=<code>`. The game sends it to
  the function `playGamesSignIn`, which links the Play Games player to the
  game account (`playGamesLinks/{playerId}`) and answers a custom token, so
  the player is signed in to the same account on every phone. Chrome starts
  the moment Play Games answers, at once without a signed-in player, and a
  link with a fragment of its own starts unchanged.
- a way past a browser that never answers (#3497): the launcher binds to the
  default browser's Custom Tabs service, and `androidbrowserhelper` waits for
  it without a time limit, so a browser whose service died and is not
  restarted (Edge, seen in Movepath) kept the splash up forever.
  `LaunchWatchdog` gives each browser 5 s to open the game, then tries Chrome,
  the other browsers that host Trusted Web Activities and finally the app's
  WebView, each with the same launch URL (Play Games code included). The
  WebView is the last resort and a reduced one: Google's sign-in refuses
  embedded WebViews and Play tips need a TWA browser. The timer pauses while
  the app is in the background. Its JVM
  tests run with `npx nx run bacteria-wars-android:test-android`
  (`./gradlew testDebugUnitTest`) and in the `Android app` workflow. Needs the web client as
  a "Game server" credential of the Play Games project, its secret as the
  function secret `PLAY_GAMES_CLIENT_SECRET`, and `PLAY_GAMES_ON` in the
  functions' `config.ts`. Achievements still unlock only in the game; the
  next step of #3175 brings them to Play Games.

## Build

Needs JDK 21 and the Android SDK (`ANDROID_HOME`, or `sdk.dir` in
`local.properties`). The Gradle wrapper downloads Gradle itself.

```bash
npx nx run bacteria-wars-android:apk               # debug APK
npx nx run bacteria-wars-android:apk:release       # release APK
npx nx run bacteria-wars-android:bundle            # release app bundle for Play
npx nx run bacteria-wars-android:lint-android      # Android lint
npx nx run bacteria-wars-android:test-android      # JVM unit tests
```

Outputs land in `app/build/outputs/`. Install a debug APK with
`adb install app/build/outputs/apk/debug/app-debug.apk`.

Plugin versions are set in `settings.gradle.kts` (`pluginManagement`), and a
run of the `wrapper` task leaves the app out of the build, so updating the
wrapper needs neither the SDK nor a plugin download:

```bash
./gradlew :wrapper --gradle-version <version> \
  --gradle-distribution-sha256-sum <sha256 of gradle-<version>-bin.zip>
```

Renovate runs the same to bump Gradle; when that run fails it keeps the old
checksum (#3292). The `Android app` workflow checks that the run works offline
and without the SDK.

The version comes from the workspace's `version.json`: 74.44.1 becomes
`versionName` 74.44.1 and `versionCode` 74044001.

The `Android app` GitHub workflow builds and lints the debug APK on every
change to this folder and keeps it as a workflow artifact, to try the app on a
phone. Each run signs it with a fresh debug key, so uninstall the previous one
before installing the next, and expect Chrome's URL bar on top: only keys
listed in `assetlinks.json` get fullscreen. The Play Games sign-in fails on
such a build as well: only keys whose SHA-1 is on the Firebase app's Android
OAuth client may sign in.

## Tips through Play Billing

Google Play allows tips to the developer only through Play Billing, so inside
the app the game never shows its Buy Me a Coffee link. It offers consumable
Play products instead, bought with the Digital Goods API and Payment Request
(`libs/features/lazy/bacteria-game/src/lib/support/`). The game tells the app
from the browser by the launch URL's `?source=twa` (set in
`app/build.gradle.kts`; the WebView fallback sends no referrer) or, for links
the app opens, by the referrer `android-app://<package>`, and keeps that in
the session storage for reloads.

This project adds what Chrome needs for that: the `billing` module of
androidbrowserhelper, `DelegationService` (registers the
`DigitalGoodsRequestHandler`), and `PaymentActivity` and `PaymentService` in
the manifest. A tip unlocks nothing, so no server checks it: the game consumes
the purchase right away, which also acknowledges it, and consumes leftovers on
the next start.

The tips are consumable one-time products, kept in `store/tips.json`: id,
net EUR base price (Play adds each region's tax: 2.52 / 4.20 / 8.40 come to
2.99 / 4.99 / 9.99 € in Germany) and a title and description for every
listing language. The deploy creates or updates them after the bundle is on
Play (`tools/bacteria-game/play-tips.ts`), as Play takes in-app products only
for an app whose bundle asks for billing; bad texts fail the deploy before
the build. The game asks Play for the ids in
`apps/bacteria-game-remote/src/environments/game-support.ts`; products
missing on Play are left out, and without any the app shows no tips.

Two things the deploy cannot do: link a payments profile to the Play Console,
and give the service account the permission to manage in-app products (Users
and permissions → the service account → app permissions). Purchases can only
be tried on a phone, with a bundle from a Play testing track and a license
tester account.

## Fullscreen needs Digital Asset Links

Chrome only hides its URL bar when the site and the app vouch for each other:

- the app names the site in its `asset_statements` (set in
  `app/build.gradle.kts`)
- the site names the app's package and the SHA-256 fingerprints of the keys it
  is signed with in
  `apps/bacteria-game-remote/src/.well-known/assetlinks.json`, deployed to
  `https://bacteria-wars.wolsok.de/.well-known/assetlinks.json`

Until a fingerprint is listed there, the app still runs, but Chrome shows a
URL bar on top of it. The Gradle build reads the package name from that file,
so it is the one place to change it.

## Releases and Google Play

The app ships with the workspace release, as an Nx `deploy` target like the
other apps. The `Deploy release` workflow runs `nx affected -t deploy` for
every release, in its own `android` leg that compares against the last
`*-android-deployed` tag. When a release touches this folder,
`nx run bacteria-wars-android:deploy` (`tools/bacteria-game/deploy-android.ts`):

1. builds the signed release APK and app bundle, with the version code of the
   release's `version.json`,
2. uploads the bundle to the **closed testing** track on Google Play (`alpha`
   in the API), so the testers of that track get it at once,
3. attaches the APK and bundle to the GitHub release as
   `bacteria-wars-<tag>.apk` and `.aab`.

Promoting a build to production stays a step in the Play Console. A release
whose bundle is on Play already skips the upload, so a failed deploy can run
again. The target does that once by itself: it runs the script through
`tools/deploy/retry-once.ts`, which repeats a failed run after 30 s, so a
single transient error of Google's APIs (a `503` from Play, #3363) does not
fail the release; the failed attempt shows as a warning in the run. When both
attempts fail, run it again by hand (Actions → Deploy release → Run workflow,
with the tag). Web changes do
not ship the app: the app shows the live site, so only changes here need a
new build.

### Store listing

The same deploy brings the Play store listing in line with `store/`:

- `store/listings/<language>/` holds `title.txt`, `short-description.txt`
  and `full-description.txt` for each language (Play takes 30, 80 and 4000
  characters),
- `store/graphics/` holds `icon.png`, `feature-graphic.png` and
  `screenshot-<n>.png`, the same for every language; the landscape
  screenshots serve phones and tablets alike.

Only what differs from Play is sent, images compared by their SHA-256, so an
unchanged listing goes to no review. Since the files sit in this project, a
change to them alone also makes the app affected and ships it with the next
release. The graphics come from the running game:

```bash
npx nx serve bacteria-game-remote                 # in one terminal
npx nx run bacteria-wars-android:store-assets     # in another
```

The matches are live, so every run draws slightly different screenshots:
commit the ones worth showing.

### Play Games Services

The game is a Play Games Services project in the Play Console, on the Cloud
project `bacteria-wars` (the Firebase project of the game). Its Publish page
(Grow users → Play Games Services → Setup and management → Publish) names what
it still needs; `store/` holds all of it:

- **Game details and graphics** (Configuration → Properties) are the store
  listing's: the display name and description from `store/listings/<language>/`,
  the hi-res icon (512 × 512) and feature graphic (1024 × 500) from
  `store/graphics/`. The Publishing API has no way to them, so they go in by
  hand, and again when the listing changes.
- **Achievements** the game lists itself, in
  `libs/features/bacteria-engine/src/lib/state/progress/play-games-achievements.json`
  next to its achievements: every one of them, in the game's order, with its
  points (a multiple of 5, 200 at most, 2000 in all) and its texts per locale.
  The spec beside it fails when the `en-US` texts or the ids drift from the
  game's, so the game's tests guard the file. The deploy creates and updates
  them as drafts through the Play Games Services Publishing API
  (`tools/bacteria-game/play-games.ts`), matched by their English name: an
  achievement renamed in the game is a new one on Play, and the deploy never
  deletes one, since that takes the players' progress on it. Delete the old
  one in the console while it is a draft; once published, Play keeps it for
  good, so rename with care. Drafts go live with the Publish button there. A
  change to the file alone does not ship the app, and the Deploy release
  workflow finds nothing to deploy for it: the achievements reach Play with
  the next release that ships the app, or with
  `npx nx run bacteria-wars-android:deploy` run locally with the secrets of
  the README's setup (the whole Android deploy, not only the sync).
- **Achievement icons** are `store/play-games/achievements/<id>.png`
  (512 × 512, transparent), drawn by

  ```bash
  npx nx run bacteria-wars-android:achievement-icons
  ```

  The API's image upload is gone, so a new or changed icon goes up by hand
  (Achievements → the achievement → Icon); the committed files show in the diff
  which ones.

The deploy takes the game's id from `app/google-services.json`. Until the
service account may edit the game, the Publishing API answers 403: the
deploy says so and leaves the achievements alone, without failing. Setting
up:

1. **The game project**, under Configuration: created on the existing Cloud
   project `bacteria-wars`, with an Android credential for
   `de.wolsok.bacteriawars`. The OAuth client it asks for comes from the
   Firebase app once both SHA-1 fingerprints (the upload key's and the Play
   app signing key's, next to the SHA-256s of `assetlinks.json`) are added to
   it in the Firebase console.
2. **Testers**: your own account, under Testers, until the game is published.
3. **The service account**: on Play Console's API access page, the Game
   Services Publishing API switched on and `play-publisher@...` granted access
   to the game.
4. **Publishing**: the OAuth consent screen of the Cloud project published,
   then Publish in the console, at least two hours before a release that
   relies on it.

### Promo video

`store/promo-video/` holds the promo videos and `videos.json` with each one's
YouTube title, description, tags and privacy, and the Play listing it belongs
to: the Bacteria Wars Short, `bacteria-wars-short-<lang>-portrait.mp4`
(English for en-US, German for de-DE), the gameplay promos
`bacteria-wars-promo-<lang>-<format>.mp4` (English and German 16:9, English
9:16) and the cinematic trailer, `bacteria-wars-trailer-landscape.mp4`, which
are on YouTube with no listing. The deploy uploads every video whose file is
not on the YouTube channel yet (see `tools/youtube/README.md`) and sets a
video with a listing as that listing's promo video. Without the YouTube
secrets it leaves the videos alone.

Every video here is a plain file, never Git LFS: the deploy runs on a
checkout without LFS and would upload the pointer in a film's place
(`tools/bacteria-game/cinematic/web-films.test.mjs` fails on one). A new or
changed video ships the app with the next release, as every change to this
folder does, and that deploy uploads it.

The YouTube API project passed YouTube's compliance audit, so a new upload
takes the privacy `videos.json` names; a video already on the channel keeps
its privacy. Play shows no private video: where the video for a listing is
private on the channel, the deploy leaves the listing's current promo video as
it is and logs the file's hash tag (what to do then: `tools/youtube/README.md`).

The Short is a Blender animation of bacteria fighting in a blood vessel,
re-edited by `npx nx run bacteria-wars-android:promo-short`
(`tools/bacteria-game/promo-video/short/short.ts`): it keeps the middle shot
of `short/source.mp4`, rebuilds the blurred background around it, fades in
the cards of `short/cards.html` with the texts of `short/copy.json` and adds
the synthesised soundtrack of `short/short-audio.ts`, timed by
`short/timeline.ts` to the burst. The `.blend` is not in the repository.

The trailer is cut from the films of `apps/bacteria-wars-cinematic`: five
feature shots, a montage of the three boss reveals and the title dish with
the game's name as its end card (36 seconds, 16:9, with sound; the name is
its only text, so the one file is the video in every language and its name
carries none). It is unlisted and belongs to no listing, so it never takes
the place of a listing's promo video.
`npx nx run bacteria-wars-cinematic:trailer` cuts it and
`npx nx run bacteria-wars-cinematic:youtube-trailer` exports it from that
cut, at about a quarter of its size (see that project's `README.md`). A
trailer cut anew is another file to the deploy, which uploads it as a new
video; the one before it stays on the channel until it is deleted in YouTube
Studio.

The gameplay promos come from the running game, like the graphics:

```bash
npx nx serve bacteria-game-remote                 # in one terminal
npx nx run bacteria-wars-android:promo-video     # in another
```

`tools/bacteria-game/promo-video/make.ts` plays four clips, records them with
Chrome's screencast, lays them into the scenes of `scenes.html` with the
captions of `copy.json` along `timeline.json`, and adds a synthesised
soundtrack. It needs an ffmpeg with libx264 (`FFMPEG`, the PATH, or
`uvx --from imageio-ffmpeg`).

Set the repository variable `PLAY_RELEASE_STATUS` to `draft` while the app's
Play setup is incomplete: Play then accepts the bundles but holds them back
instead of rolling them out.

The `Android app` workflow can still build the signed artifacts by hand
(Actions → Android app → Run workflow), without publishing them.

### One-time setup

1. An upload key, kept outside the repository:

   ```bash
   keytool -genkeypair -keystore upload.jks -alias upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

2. The key in the repository secrets. Locally, the same values go into the
   environment, with `ANDROID_KEYSTORE_FILE` pointing at the keystore instead
   of the base64 secret.

   | Secret                      | Value                   |
   | --------------------------- | ----------------------- |
   | `ANDROID_KEYSTORE_BASE64`   | `base64 -w0 upload.jks` |
   | `ANDROID_KEYSTORE_PASSWORD` | the keystore password   |
   | `ANDROID_KEY_ALIAS`         | `upload`                |
   | `ANDROID_KEY_PASSWORD`      | the key password        |

3. The app `de.wolsok.bacteriawars` in the Play Console with Play App
   Signing. Play takes the first bundle of a new app only through the
   console, so upload one by hand once.

4. A service account that may upload:
   `play-publisher@bacteria-wars.iam.gserviceaccount.com` in the GCP project
   `bacteria-wars`, with the Google Play Android Developer API enabled. It
   has no key: `deploy.yml` takes it by Workload Identity
   (`tools/ci/google-deploy-identity.mjs`) for an hour's access token, which
   reaches `deploy-android.ts` as `PLAY_ACCESS_TOKEN`. In the Play Console,
   under Users and permissions, invite it with access to the app and the
   permission to release to testing tracks.

5. Both SHA-256 fingerprints in `assetlinks.json`, then a web deploy: the one
   of the upload key (`keytool -list -v -keystore upload.jks`), for APKs
   installed outside Play, and the one of the app signing key from Play
   Console → Test and release → App integrity, for installs from Play.
