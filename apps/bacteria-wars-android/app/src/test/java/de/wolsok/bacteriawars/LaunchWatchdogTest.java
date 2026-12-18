package de.wolsok.bacteriawars;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class LaunchWatchdogTest {
  private static final String EDGE = "com.microsoft.emmx";
  private static final String CHROME = LaunchWatchdog.CHROME;
  private static final String FIREFOX = "org.mozilla.firefox";
  private static final long TIMEOUT_MS = 5000;

  private final FakeScheduler scheduler = new FakeScheduler();
  private final FakeLaunch launch = new FakeLaunch();

  private LaunchWatchdog watchdog(String... twaBrowsers) {
    return new LaunchWatchdog(scheduler, launch, Arrays.asList(twaBrowsers), TIMEOUT_MS);
  }

  @Test
  public void armsTheTimerWithTheTimeLimit() {
    watchdog(EDGE, CHROME).watch(EDGE);

    assertEquals(TIMEOUT_MS, scheduler.delayMs);
  }

  @Test
  public void opensChromeWhenTheDefaultBrowserStalls() {
    watchdog(EDGE, FIREFOX, CHROME).watch(EDGE);

    scheduler.fire();

    assertEquals(Arrays.asList(CHROME), launch.browsers);
  }

  @Test
  public void opensTheNextBrowserWhenChromeStalls() {
    watchdog(CHROME, FIREFOX, EDGE).watch(CHROME);

    scheduler.fire();

    assertEquals(Arrays.asList(FIREFOX), launch.browsers);
  }

  @Test
  public void takesTheOthersInTheirOrderWithoutChrome() {
    watchdog(EDGE, FIREFOX).watch(EDGE);

    scheduler.fire();

    assertEquals(Arrays.asList(FIREFOX), launch.browsers);
  }

  @Test
  public void watchesEveryFurtherTryAndNeverRepeatsOne() {
    watchdog(EDGE, CHROME, FIREFOX).watch(EDGE);

    scheduler.fire();
    scheduler.fire();

    assertEquals(Arrays.asList(CHROME, FIREFOX), launch.browsers);
  }

  @Test
  public void opensTheWebViewOnceEveryBrowserStalled() {
    watchdog(EDGE, CHROME).watch(EDGE);

    scheduler.fire();
    scheduler.fire();

    assertEquals(Arrays.asList(CHROME), launch.browsers);
    assertEquals(1, launch.webViews);
    assertTrue("nothing is watched after the WebView", scheduler.pending == null);
  }

  @Test
  public void opensTheWebViewWhenTheStalledBrowserIsTheOnlyOne() {
    watchdog(EDGE).watch(EDGE);

    scheduler.fire();

    assertEquals(0, launch.browsers.size());
    assertEquals(1, launch.webViews);
  }

  @Test
  public void doesNothingWhenTheBrowserOpenedInTime() {
    watchdog(EDGE, CHROME).watch(EDGE);
    launch.opened = true;

    scheduler.fire();

    assertEquals(0, launch.browsers.size());
    assertEquals(0, launch.webViews);
  }

  @Test
  public void doesNothingOnceStopped() {
    LaunchWatchdog watchdog = watchdog(EDGE, CHROME);
    watchdog.watch(EDGE);

    watchdog.stop();

    assertTrue("the timer is cancelled", scheduler.pending == null);
    assertEquals(0, launch.browsers.size());
    assertEquals(0, launch.webViews);
  }

  @Test
  public void aStopBetweenTheTimerAndItsTaskStillLaunchesNothing() {
    LaunchWatchdog watchdog = watchdog(EDGE, CHROME);
    watchdog.watch(EDGE);
    Runnable late = scheduler.pending;

    watchdog.stop();
    late.run();

    assertEquals(0, launch.browsers.size());
    assertEquals(0, launch.webViews);
  }

  @Test
  public void holdsTheTimerWhilePaused() {
    LaunchWatchdog watchdog = watchdog(EDGE, CHROME);
    watchdog.watch(EDGE);
    Runnable late = scheduler.pending;

    watchdog.pause();
    late.run();

    assertTrue("the timer is cancelled", scheduler.pending == null);
    assertEquals(0, launch.browsers.size());
  }

  @Test
  public void resumeGivesTheCurrentBrowserItsTimeAgain() {
    LaunchWatchdog watchdog = watchdog(EDGE, CHROME);
    watchdog.watch(EDGE);
    watchdog.pause();

    watchdog.resume();
    scheduler.fire();

    assertEquals(TIMEOUT_MS, scheduler.delayMs);
    assertEquals(Arrays.asList(CHROME), launch.browsers);
  }

  @Test
  public void aWatchStartedWhilePausedWaitsForResume() {
    LaunchWatchdog watchdog = watchdog(EDGE, CHROME);
    watchdog.pause();

    watchdog.watch(EDGE);

    assertTrue("no timer while paused", scheduler.pending == null);
    watchdog.resume();
    scheduler.fire();
    assertEquals(Arrays.asList(CHROME), launch.browsers);
  }

  @Test
  public void resumeBeforeAnyWatchArmsNothing() {
    watchdog(EDGE, CHROME).resume();

    assertTrue(scheduler.pending == null);
  }

  @Test
  public void trustsOnlyBrowsersWithATwaService() {
    String serviceOnly = "com.example.twa.service";

    assertEquals(
        Arrays.asList(EDGE, CHROME),
        LaunchWatchdog.trustedBrowsers(
            Arrays.asList(EDGE, serviceOnly, CHROME, EDGE),
            Arrays.asList(CHROME, EDGE, FIREFOX)));
  }

  /** Holds the one task the watchdog has pending; the test fires it. */
  private static final class FakeScheduler implements LaunchWatchdog.Scheduler {
    Runnable pending;
    long delayMs;

    @Override
    public void postDelayed(Runnable task, long delayMs) {
      pending = task;
      this.delayMs = delayMs;
    }

    @Override
    public void cancel(Runnable task) {
      if (pending == task) {
        pending = null;
      }
    }

    void fire() {
      Runnable task = pending;
      pending = null;
      task.run();
    }
  }

  private static final class FakeLaunch implements LaunchWatchdog.Launch {
    final List<String> browsers = new ArrayList<>();
    int webViews;
    boolean opened;

    @Override
    public boolean opened() {
      return opened;
    }

    @Override
    public void openIn(String browser) {
      browsers.add(browser);
    }

    @Override
    public void openInWebView() {
      webViews++;
    }
  }
}
