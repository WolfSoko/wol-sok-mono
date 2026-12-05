# Spec: Bacteria Wars stability follow-ups ([#3382](https://github.com/WolfSoko/wol-sok-mono/issues/3382))

## Goal

Close the gaps the stability check of 2026-12-04 found that are still open,
and record the ones that are already fixed, so the issue can be closed.

Status of the issue's findings on `main` (2026-12-05):

| #   | Finding                                                                                     | Status                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `admincommand`: Remote Config "ETag must be a non-empty string" (6x on Nov 22, 22:38–23:41) | **Fixed** by [#3214](https://github.com/WolfSoko/wol-sok-mono/pull/3214), merged Nov 22 23:11; the last errors fell before that release was live. `toggles.spec.ts` and `admin.emulator.ts` keep it.                        |
| 2   | Deploys failed on Nov 28: `nodejs26` not supported on GCF Gen1                              | **Fixed** by [#3304](https://github.com/WolfSoko/wol-sok-mono/pull/3304): `engines.node` is `22`, `package-json.spec.ts` keeps it, and a Renovate rule leaves the engine alone. This is the runtime pin the issue asks for. |
| 3   | `featureBest` DEADLINE_EXCEEDED (1x)                                                        | Keep an eye on it (follow-up only if it happens again)                                                                                                                                                                      |
| 4   | `hourly` "Could not write the statistics" (1x)                                              | Keep an eye on it                                                                                                                                                                                                           |
| 5   | `rebuildTop` 429 to Pub/Sub push (1x)                                                       | Pub/Sub retries; nothing to do                                                                                                                                                                                              |
| 6   | `publicSite` 404 for `/` and assets from one Edge client                                    | One-off; `/` is not a rewritten path                                                                                                                                                                                        |

The remaining code gap: **the Android app sends no crash reports.** The web
game inside the app reports to Sentry, but a crash of the app's own Java code
(`BacteriaWarsApplication`, `PlayGamesLauncherActivity`, `DelegationService`,
Play Billing, the Play Games SDK) shows up nowhere except Android vitals.

## Scope

1. Add **Firebase Crashlytics** to `apps/bacteria-wars-android`: the Gradle
   plugin `com.google.firebase.crashlytics` (3.0.8) and the library
   `com.google.firebase:firebase-crashlytics` from the existing Firebase BoM
   (35.2.0). The app already registers with the Firebase project
   `bacteria-wars` (`google-services.json`), so no new configuration is needed.
2. Update the game's **privacy policy**, section 6 (Android app), in German and
   English: Crashlytics reports crashes of the app with the stack trace, device
   model, OS and app version, and a Crashlytics installation ID; legal basis
   Art. 6 (1) (f) GDPR, as for Sentry. A spec line keeps it, in both languages.
3. Update the app's `README.md` and the Android section of `CLAUDE.md` with the
   new service.

## Non-goals (raised to the manager, not done here)

- **Error Reporting / alert notifications** in the Google Cloud console: a
  console setting, filed as a manual step for the owner.
- **App Check** (Play Integrity for the app, reCAPTCHA Enterprise for the web):
  a larger change that can lock clients out. It needs its own issue and rollout
  (monitor mode first).
- Retries or batching for `featureBest` and `hourly`: one transient failure
  each, nothing to act on yet.
- Moving the four `auth.user()` triggers to 2nd gen: there is no 2nd-gen
  `onCreate`/`onDelete` trigger without Identity Platform blocking functions.
  The Node 22 pin is in place.

## Decisions

- **Crashlytics, not Sentry's Android SDK**: the issue asks for Crashlytics,
  the app is already a Firebase app with the BoM, and Crashlytics needs no DSN,
  no extra vendor in the privacy policy and no Sentry project.
- **No Crashlytics NDK** and no custom keys or logs: the app has no native code
  and holds no game data. No user id is set, so reports carry no account id.
- **Collection on by default**, under legitimate interest, as the web game's
  Sentry reports are. Analytics stays as it is.
- The Play Console **Data safety** form must declare "Crash logs" and
  "Diagnostics" (collected, not shared, not optional): filed as a manual step,
  since only the owner can submit it, before the next production release.

## Acceptance

1. `app/build.gradle.kts` applies `com.google.firebase.crashlytics` and depends
   on `firebase-crashlytics` without a version (from the BoM); the root
   `build.gradle.kts` declares the plugin at 3.0.8 with `apply false`.
2. The PR's `Android app` workflow (`android.yml`: assemble and lint) is green.
3. The privacy policy names Crashlytics in section 6, in German and English;
   `privacy.component.spec.ts` checks both.
4. `README.md` of the app and `CLAUDE.md` name Crashlytics.
5. `npx nx affected -t lint,test` is green.
6. Manual, after the release (not in CI, which has no device): the owner
   installs a debug build with a temporary test crash
   (`throw new RuntimeException("Crashlytics test")` behind a button or on
   launch, never committed), starts the app again and sees the report in the
   Crashlytics console of `bacteria-wars`. The PR notes it as open until done.

## Open questions

None for the build. The manual steps (Data safety form, alert notifications)
and the follow-up (App Check) go to the manager.
