package de.wolsok.bacteriawars;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsService;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import com.google.android.gms.games.GamesSignInClient;
import com.google.android.gms.games.PlayGames;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.SessionStore;
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore;
import com.google.androidbrowserhelper.trusted.TwaLauncher;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The app's launcher: hands the game the player's Play Games sign-in
 * (#3175). It holds Chrome back until Play Games has said whether the
 * player is signed in (the silent sign-in {@link BacteriaWarsApplication}
 * starts) and, if so, asks for a one-time server auth code for the game's
 * web OAuth client, which the game sends to its functions: they link the
 * Play Games player to the game account and sign the game in to it. The
 * code goes in the launch URL's fragment ({@code #play-games=<code>}),
 * which no server sees; the game takes it out of the address at once.
 *
 * <p>Chrome starts the moment Play Games answers, and at once when it
 * cannot answer; {@link #MAX_WAIT_MS} is only the worst case. A link that
 * carries a fragment of its own ({@code #friend=…}) starts unchanged.
 *
 * <p>A browser whose Custom Tabs service never connects would keep the
 * splash up forever (#3497): {@link LaunchWatchdog} gives each browser
 * {@link #BROWSER_TIMEOUT_MS}, then tries Chrome, the other TWA browsers and
 * finally the app's WebView, every try with the same launch URL.
 */
public class PlayGamesLauncherActivity extends LauncherActivity {
  /** The longest the launch waits for Play Games. */
  private static final long MAX_WAIT_MS = 3000;
  /** The fragment key the game reads the code from (`PLAY_GAMES_FRAGMENT_KEY`). */
  private static final String FRAGMENT_KEY = "play-games";
  /** The longest a browser may take to open the game before the next one is tried. */
  private static final long BROWSER_TIMEOUT_MS = 5000;

  private final Handler handler = new Handler(Looper.getMainLooper());
  @Nullable private String serverAuthCode;
  private boolean launched;
  /**
   * Set once the activity is gone: the SDK's listeners are not bound to it,
   * so a late answer must neither launch nor ask the SDK again.
   */
  private boolean destroyed;
  /** The launcher of the current try, which the next try gives up. */
  @Nullable private TwaLauncher twaLauncher;
  /** The browser the watchdog chose for the current try; null for the first one. */
  @Nullable private String fallbackBrowser;
  @Nullable private LaunchWatchdog watchdog;
  /**
   * Whether the launcher is in the foreground. Kept apart from the watchdog,
   * which exists only once Play Games answered: a player who left during that
   * wait must find the watchdog paused.
   */
  private boolean started;

  @Override
  protected boolean shouldLaunchImmediately() {
    return false;
  }

  @Override
  protected void onCreate(@Nullable Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    // Back from Chrome, the activity only finishes (see LauncherActivity).
    if (isFinishing()) {
      return;
    }
    handler.postDelayed(() -> launchWith(null), MAX_WAIT_MS);
    GamesSignInClient signIn = PlayGames.getGamesSignInClient(this);
    signIn
        .isAuthenticated()
        .addOnCompleteListener(
            authenticated -> {
              if (destroyed || launched) {
                return;
              }
              if (!authenticated.isSuccessful()
                  || !authenticated.getResult().isAuthenticated()) {
                launchWith(null);
                return;
              }
              signIn
                  .requestServerSideAccess(
                      getString(R.string.default_web_client_id), false)
                  .addOnCompleteListener(
                      code -> launchWith(code.isSuccessful() ? code.getResult() : null));
            });
  }

  @Override
  protected void onStart() {
    super.onStart();
    started = true;
    if (watchdog != null) {
      watchdog.resume();
    }
  }

  @Override
  protected void onStop() {
    started = false;
    if (watchdog != null) {
      watchdog.pause();
    }
    super.onStop();
  }

  @Override
  protected void onDestroy() {
    destroyed = true;
    if (watchdog != null) {
      watchdog.stop();
    }
    handler.removeCallbacksAndMessages(null);
    super.onDestroy();
  }

  /** Starts Chrome once, with the code where there is one. */
  private void launchWith(@Nullable String code) {
    if (launched || destroyed || isFinishing()) {
      return;
    }
    launched = true;
    handler.removeCallbacksAndMessages(null);
    serverAuthCode = code;
    launchTwa();
    watchLaunch();
  }

  /** Arms the watchdog for the first try, unless it already opened or needs no browser service. */
  private void watchLaunch() {
    if (isFinishing() || twaLauncher == null || twaLauncher.getProviderPackage() == null) {
      return;
    }
    watchdog =
        new LaunchWatchdog(
            new HandlerScheduler(), new WatchedLaunch(), twaBrowsers(), BROWSER_TIMEOUT_MS);
    if (!started) {
      watchdog.pause();
    }
    watchdog.watch(twaLauncher.getProviderPackage());
  }

  @Override
  protected TwaLauncher createTwaLauncher() {
    twaLauncher =
        fallbackBrowser == null
            ? super.createTwaLauncher()
            : new TwaLauncher(
                this,
                fallbackBrowser,
                SessionStore.makeSessionId(getTaskId()),
                new SharedPreferencesTokenStore(this));
    return twaLauncher;
  }

  /**
   * The installed browsers that host Trusted Web Activities, in the order
   * Android lists their services. Only real browsers count, as for
   * androidbrowserhelper's own pick: the launch URL may carry the one-time
   * Play Games code.
   */
  private List<String> twaBrowsers() {
    PackageManager packageManager = getPackageManager();
    List<String> twaServices = new ArrayList<>();
    for (ResolveInfo service :
        packageManager.queryIntentServices(
            new Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION),
            PackageManager.GET_RESOLVED_FILTER)) {
      if (service.filter != null
          && service.filter.hasCategory(CustomTabsService.TRUSTED_WEB_ACTIVITY_CATEGORY)) {
        twaServices.add(service.serviceInfo.packageName);
      }
    }
    Set<String> browsers = new HashSet<>();
    Intent openWebPage =
        new Intent(Intent.ACTION_VIEW)
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .setData(Uri.fromParts("https", "", null));
    for (ResolveInfo browser :
        packageManager.queryIntentActivities(openWebPage, PackageManager.MATCH_ALL)) {
      browsers.add(browser.activityInfo.packageName);
    }
    return LaunchWatchdog.trustedBrowsers(twaServices, browsers);
  }

  /** Unbinds the stalled browser, so a late connection launches nothing. */
  private void abandonCurrentTry() {
    if (twaLauncher != null) {
      twaLauncher.destroy();
    }
  }

  private final class HandlerScheduler implements LaunchWatchdog.Scheduler {
    @Override
    public void postDelayed(Runnable task, long delayMs) {
      handler.postDelayed(task, delayMs);
    }

    @Override
    public void cancel(Runnable task) {
      handler.removeCallbacks(task);
    }
  }

  private final class WatchedLaunch implements LaunchWatchdog.Launch {
    /** The library's completion callback finishes the activity once the browser has the game. */
    @Override
    public boolean opened() {
      return destroyed || isFinishing();
    }

    @Override
    public void openIn(String browser) {
      abandonCurrentTry();
      fallbackBrowser = browser;
      launchTwa();
    }

    @Override
    public void openInWebView() {
      abandonCurrentTry();
      TwaLauncher.WEBVIEW_FALLBACK_STRATEGY.launch(
          PlayGamesLauncherActivity.this,
          new TrustedWebActivityIntentBuilder(getLaunchingUrl()),
          null,
          PlayGamesLauncherActivity.this::finish);
    }
  }

  @Override
  protected Uri getLaunchingUrl() {
    Uri url = super.getLaunchingUrl();
    if (serverAuthCode == null || url.getFragment() != null) {
      return url;
    }
    return url.buildUpon()
        .encodedFragment(FRAGMENT_KEY + "=" + Uri.encode(serverAuthCode))
        .build();
  }
}
