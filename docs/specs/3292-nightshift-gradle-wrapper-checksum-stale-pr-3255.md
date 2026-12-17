# Renovate leaves the Gradle wrapper checksum stale (#3292)

Issue: [#3292](https://github.com/WolfSoko/wol-sok-mono/issues/3292). Seen on Renovate's
[#3255](https://github.com/WolfSoko/wol-sok-mono/pull/3255) twice: 9.9.2 → 9.9.3, fixed by hand in
[#3295](https://github.com/WolfSoko/wol-sok-mono/pull/3295), then 9.9.3 → 9.9.4.

## Problem

Renovate's `gradle-wrapper` manager bumps `distributionUrl` in
`apps/bacteria-wars-android/gradle/wrapper/gradle-wrapper.properties` and then, in its artifact
step, runs `./gradlew :wrapper --gradle-distribution-url <url> --gradle-distribution-sha256-sum <sum>`
in `apps/bacteria-wars-android` to write the new checksum. Renovate swallows a failure of that command
with a warning ("Error executing gradle wrapper update command. It can be not a critical one
though."), so the PR keeps the old `distributionSha256Sum`, reports no artifact problem for the file,
and the `Android app` workflow fails with "Verification of Gradle distribution failed".

Why the command fails: `:wrapper` is a task of the root project, but Gradle first configures every
project of the build. Today that means resolving the Android Gradle plugin, Google Services and
Crashlytics from the root `build.gradle.kts` and configuring `:app`, which needs an Android SDK
(Renovate's container has none) and reads files outside the app folder. Reproduced locally without
an SDK: the run dies while configuring the root project and `:app` (here on Maven Central's rate
limit, before even reaching the SDK check). Renovate's own logs could not be read, so which of these
hit Renovate is not confirmed; the fix removes all of them.

## Goal

`./gradlew :wrapper …` succeeds with only a JDK and services.gradle.org: no Android SDK, no plugin
repository, no `:app` configuration. Renovate's artifact step then writes URL and checksum together,
and wrapper bumps arrive green, with no change outside this repo.

## Non-goals

- No change to `WolfSoko/nx-renovate-self-hosted` (global `binarySource`, JDK setup).
- Not disabling the `gradle-wrapper` manager, not dropping `distributionSha256Sum` (options 2 and 4 of
  the issue), no workflow pushing fixes onto Renovate branches (option 3).
- The npm artifact failure on #3255 (`EALLOWREMOTE` for `package-lock.json`) is a different problem,
  raised separately.

## Decisions

1. **`settings.gradle.kts` includes `:app` only when the build is not a wrapper run**
   (`gradle.startParameter.taskNames` holds `wrapper` or `:wrapper`; Gradle lists the task's options
   there too, so the check looks for the task among them). A wrapper run then configures the root
   project alone. Reason: the root cause is that the wrapper task drags in the whole Android build.
2. **Plugin versions move from the root `build.gradle.kts` into `pluginManagement { plugins { … } }`
   of `settings.gradle.kts`; the root `build.gradle.kts` goes.** `app/build.gradle.kts` keeps its
   `plugins { id(…) }` without versions. Reason: with versions declared in settings, the root project
   resolves no plugin, so a wrapper run needs no Maven repository either. Renovate's Gradle manager
   reads `settings.gradle.kts` (`/\.gradle(\.kts)?$/`) and the `id(…) version …` syntax, so plugin
   updates keep coming.
3. **The `Android app` workflow proves it on every run**: a step before the build runs
   `./gradlew --offline :wrapper` with the file's own URL and checksum, with `ANDROID_HOME` and
   `ANDROID_SDK_ROOT` unset and an empty `GRADLE_USER_HOME` (`setup-gradle`'s cache would hold the
   plugins, so `--offline` alone would not notice a plugin lookup), and fails on any change to
   `gradle/wrapper/`. Reason: a later edit that
   makes the wrapper run configure the app again would otherwise only show at the next Gradle release.

## Acceptance

- A1: Without an Android SDK and with `--offline`, `./gradlew :wrapper --gradle-distribution-url
  <9.9.4 url> --gradle-distribution-sha256-sum <official sum>` succeeds and changes exactly the two
  lines `distributionUrl` and `distributionSha256Sum`; `gradlew`, `gradlew.bat` and the jar stay as they are.
- A2: The `Android app` workflow is green on the PR: the new wrapper step passes and `lintDebug
  assembleDebug` still builds with the plugin versions from settings.
- A3: The plugin versions sit in `settings.gradle.kts`, the root `build.gradle.kts` is gone, the
  README's build notes say why the wrapper run skips the app.
- A4: After the merge, Renovate's next rebase of #3255 brings `distributionSha256Sum` of 9.9.4
  (`b2e94884…9f9b`) with the URL (checked after deploy; it depends on Renovate's run).

## Open questions

- None blocking. If A4 still fails, the next suspect is Renovate's container (no JDK at all), which
  only `nx-renovate-self-hosted` can fix.
