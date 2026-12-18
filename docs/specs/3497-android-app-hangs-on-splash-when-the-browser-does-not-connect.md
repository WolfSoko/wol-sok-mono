# #3497 Android app hangs on the splash when the browser's Custom Tabs service does not connect

## Goal

The Bacteria Wars app (`apps/bacteria-wars-android`) always reaches the game,
even when the default browser's `CustomTabsConnectionService` never answers.

Today `PlayGamesLauncherActivity` (a `LauncherActivity` of
`androidbrowserhelper` 2.7.4) hands the launch to `TwaLauncher`, which binds to
the TWA provider `TwaProviderPicker` chose (the default browser, say Microsoft
Edge) and waits for `onCustomTabsServiceConnected`. When the bind succeeds but
the connection never comes (Movepath's log, wolfsoko-org/pushup-stats-service#1955:
Edge's `privileged_process0` died, Android delays the service restart because
"all clients are frozen"), nothing happens: the library has no time limit and
no fallback, so the splash stays up forever.

## Non-goals

- No change to which browser the app tries first: the default browser keeps
  the first try (excluding Edge up front is the optional point of #1955 and
  waits for its reproduction).
- No upgrade of `androidbrowserhelper` (2.8.0 adds no time limit either).
- No change to the Play Games hand-over (#3175): the code is fetched as
  before, and every attempt carries the same launch URL.
- Movepath's wrapper is not changed here; the approach is described on
  #1955 so it can copy it.

## Decisions

1. **A watchdog after the launch, in the app.** After `launchTwa()` the
   launcher arms a timer of `PROVIDER_TIMEOUT_MS` (5 s). The launch counts as
   done once the library's completion callback finished the activity (the TWA
   intent was sent) or a fallback opened. When the timer fires first, the
   provider counts as stalled. Reason: the library offers no hook for "bound
   but never connected", but `createTwaLauncher()`, `launchTwa()` and
   `isFinishing()` are enough to detect and recover from it without forking it.
   5 s: Chrome's cold start including the bind usually takes well under 2 s
   even on slow phones, and the issue asks for "a few seconds".
2. **Recovery order: another TWA browser, Chrome first, then the WebView.**
   On a stall the launcher destroys the stalled `TwaLauncher` (unbinds, so a
   late connection launches nothing: `launchWhenSplashScreenReady` returns once
   it is destroyed) and launches again through `launchTwa()`, with
   `createTwaLauncher()` returning a launcher bound to the next TWA-capable
   browser not tried yet: `com.android.chrome` if installed, else the others
   in the order Android lists them. Each new try is watched the same way. When
   no TWA browser is left, the game opens in the app's own WebView
   (`TwaLauncher.WEBVIEW_FALLBACK_STRATEGY`), the fallback the manifest
   already names for devices without a TWA browser. Reason for the WebView
   rather than a Custom Tab or a browser tab: both of those go through a
   browser again, possibly the stalled one, while the WebView needs no other
   process to answer.
3. **The decision is a plain Java class.** `LaunchWatchdog` holds the timer
   logic and the choice of the next browser behind two small interfaces (a
   scheduler, the launcher's actions), so JVM unit tests (JUnit 4, Gradle
   `testDebugUnitTest`) cover it without Robolectric or a device. The activity
   only adapts it: a `Handler` as the scheduler, `launchTwa()` and the WebView
   strategy as the actions, `PackageManager` for the TWA browsers.
4. **CI runs the unit tests.** `android.yml` gains `testDebugUnitTest` beside
   `lintDebug assembleDebug`, and the project gains the Nx target
   `test-android` (named like `lint-android`, not `test`: the Nx Cloud workers
   have no Android SDK).

## Acceptance

1. A JVM test shows: no answer within the time limit starts the game in Chrome
   when the stalled browser was another one; in the next TWA browser when Chrome
   stalled; in the WebView once every TWA browser stalled; and nothing happens
   when the browser opened in time or the activity is gone.
2. The launcher wires the watchdog: armed after every launch, stopped in
   `onDestroy`, a stalled launcher destroyed before the next try, and the
   Play Games fragment kept on every try (`getLaunchingUrl()` is unchanged).
3. `./gradlew lintDebug testDebugUnitTest assembleDebug` is green in the
   `Android app` workflow.
4. README names the time limit and the fallback order.
5. Manual check on a phone (owner, after the release reaches the alpha track):
   with Edge as default browser and its Custom Tabs service stalled, the game
   opens within about 5 s in Chrome; force-stopping Edge or making Chrome the
   default launches as before. Not reproducible in a cloud session (no device),
   so it is noted in the PR as open.
6. The approach is posted on wolfsoko-org/pushup-stats-service#1955.

## Open questions

- Is Edge unreliable as a TWA provider in general, or only a stuck Edge
  process? Only the manual reproduction answers it; if Edge fails in general,
  a later change can skip it up front (both wrappers).
