# Plan: Renovate leaves the Gradle wrapper checksum stale (#3292)

Spec: [docs/specs/3292-nightshift-gradle-wrapper-checksum-stale-pr-3255.md](../specs/3292-nightshift-gradle-wrapper-checksum-stale-pr-3255.md)

1. **Guard first** — `.github/workflows/android.yml`: step "Wrapper update needs no Android build"
   before the build, which reads URL and checksum from `gradle-wrapper.properties`, runs
   `env -u ANDROID_HOME -u ANDROID_SDK_ROOT ./gradlew --offline :wrapper --gradle-distribution-url … --gradle-distribution-sha256-sum …`
   and `git diff --exit-code -- gradle/wrapper`. Locally it fails on today's settings (A1).
   Commit: `ci(github): check that the Gradle wrapper updates without the Android build`.
2. **Fix** — `apps/bacteria-wars-android/settings.gradle.kts`: plugin versions in
   `pluginManagement.plugins`, `include(":app")` only outside a wrapper run; delete
   `apps/bacteria-wars-android/build.gradle.kts`; README note. Local check: the step's command
   passes, and a 9.9.4 run writes both lines (A1). Commit:
   `fix(bacteria-wars-android): update the Gradle wrapper without configuring the app`.
3. **PR** with spec, plan and code, `Closes #3292`; the `Android app` workflow is the build check (A2).
4. **Review** by a fresh subagent, findings fixed, review posted on the PR.
5. **Merge**, then watch #3255's next Renovate rebase for A4.
