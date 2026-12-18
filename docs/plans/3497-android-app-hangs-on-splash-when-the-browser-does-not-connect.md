# Plan for #3497: launch watchdog in the Android app

Spec: `docs/specs/3497-android-app-hangs-on-splash-when-the-browser-does-not-connect.md`.

1. **Unit test setup and failing tests.**
   - `apps/bacteria-wars-android/app/build.gradle.kts`: `testImplementation("junit:junit:4.13.2")`.
   - `app/src/test/java/de/wolsok/bacteriawars/LaunchWatchdogTest.java`: fake
     scheduler (runs a pending task on demand) and fake launcher (records
     tries). Cases: stall of the default browser → Chrome; stall of Chrome →
     next browser; all stalled → WebView; opened in time → nothing; stopped →
     nothing; Chrome not installed → others in order; the stalled browser is
     never tried again.
2. **`LaunchWatchdog`** (`app/src/main/java/de/wolsok/bacteriawars/LaunchWatchdog.java`):
   plain Java, interfaces `Scheduler` and `Launch`, `watch(provider)`, `stop()`;
   makes the tests green.
3. **Wire it into `PlayGamesLauncherActivity`**: `createTwaLauncher()` keeps
   the launcher and binds to the chosen fallback browser; after `launchTwa()`
   the watchdog watches the provider; `onDestroy` stops it; TWA browsers from
   `PackageManager` (Custom Tabs services with the TWA category).
4. **CI and Nx**: `android.yml` runs `testDebugUnitTest`; `project.json` gets
   `test-android` (`./gradlew testDebugUnitTest`).
5. **Docs**: README (launcher paragraph: time limit and fallback order).

Commit: one `fix(bacteria-wars-android): ...` commit with spec, plan, code,
tests and docs (the tests cannot run in the cloud session without an Android
SDK; the `Android app` workflow on the PR runs them).
