package de.wolsok.bacteriawars;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Keeps the launch from hanging on the splash (#3497). androidbrowserhelper
 * binds to the chosen browser's Custom Tabs service and waits for it without
 * a time limit: when the service has died and Android delays its restart
 * (Edge's {@code privileged_process0}, "all clients are frozen"), the splash
 * stays up forever.
 *
 * <p>After each launch the watchdog waits {@code timeoutMs}. If the browser
 * has not opened by then, it counts as stalled and the game opens in the next
 * TWA browser not tried yet, Chrome first, then the others in the order
 * Android lists them, each watched the same way. Once none is left, the game
 * opens in the app's WebView, which needs no other process to answer.
 *
 * <p>Plain Java, so its JVM test covers it without a device.
 */
final class LaunchWatchdog {
  /** The browser tried first after a stall, where installed. */
  static final String CHROME = "com.android.chrome";

  /** Runs the timer, on the main thread in the app. */
  interface Scheduler {
    void postDelayed(Runnable task, long delayMs);

    void cancel(Runnable task);
  }

  /** What the launcher does for the watchdog. */
  interface Launch {
    /** Whether the game is open: the browser took the launch, or the launcher is gone. */
    boolean opened();

    /** Gives up the stalled browser and launches the game in {@code browser}. */
    void openIn(String browser);

    /** Gives up the stalled browser and launches the game in the app's WebView. */
    void openInWebView();
  }

  private final Scheduler scheduler;
  private final Launch launch;
  private final List<String> twaBrowsers;
  private final long timeoutMs;
  private final Set<String> tried = new HashSet<>();
  private final Runnable onTimeout = this::onTimeout;
  private String current;
  private boolean stopped;
  private boolean paused;

  /**
   * @param twaBrowsers the installed browsers that host Trusted Web
   *     Activities, in the order Android lists them
   */
  LaunchWatchdog(Scheduler scheduler, Launch launch, List<String> twaBrowsers, long timeoutMs) {
    this.scheduler = scheduler;
    this.launch = launch;
    this.twaBrowsers = new ArrayList<>(twaBrowsers);
    this.timeoutMs = timeoutMs;
  }

  /**
   * The packages that may receive the launch after a stall: those with a TWA
   * Custom Tabs service that are browsers too (open web pages), once each, in
   * the order of {@code twaServices}. An app offering the service alone is no
   * browser the player chose and must not get the Play Games code.
   */
  static List<String> trustedBrowsers(List<String> twaServices, Collection<String> browsers) {
    List<String> trusted = new ArrayList<>();
    for (String candidate : twaServices) {
      if (browsers.contains(candidate) && !trusted.contains(candidate)) {
        trusted.add(candidate);
      }
    }
    return trusted;
  }

  /** Watches a launch that has just started in {@code browser}. */
  void watch(String browser) {
    if (stopped) {
      return;
    }
    current = browser;
    tried.add(browser);
    arm();
  }

  /**
   * Holds the timer while the launcher is in the background: Android may
   * refuse to start the next browser from there, and a player who left the
   * splash should not find the game opening behind them.
   */
  void pause() {
    paused = true;
    scheduler.cancel(onTimeout);
  }

  /** Gives the current browser its full time again once the launcher is back. */
  void resume() {
    paused = false;
    arm();
  }

  private void arm() {
    scheduler.cancel(onTimeout);
    if (!stopped && !paused && current != null) {
      scheduler.postDelayed(onTimeout, timeoutMs);
    }
  }

  /** Ends the watch for good: the launcher is gone. */
  void stop() {
    stopped = true;
    scheduler.cancel(onTimeout);
  }

  private void onTimeout() {
    if (stopped || paused || launch.opened()) {
      return;
    }
    String next = nextBrowser();
    if (next == null) {
      stopped = true;
      launch.openInWebView();
      return;
    }
    launch.openIn(next);
    watch(next);
  }

  /** The next browser not tried yet, Chrome first, or null when none is left. */
  private String nextBrowser() {
    if (twaBrowsers.contains(CHROME) && !tried.contains(CHROME)) {
      return CHROME;
    }
    for (String browser : twaBrowsers) {
      if (!tried.contains(browser)) {
        return browser;
      }
    }
    return null;
  }
}
