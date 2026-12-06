# Spec #3405: after a deploy, open game clients recover from old JS modules (404)

## Goal

A Bacteria Wars client still running the previous build (an open tab, an
installed PWA or the Android TWA) ends up on the new build after a deploy on
its own, without a broken screen and without cutting off a running match or
replay.

## Where the 404 comes from

The game's lazy chunks (`/*.js`) have hashed names, and every Firebase Hosting
release replaces the whole `dist/apps/bacteria-game-remote` folder: the old
names answer 404 from the moment the release is live.

- **Through the service worker.** `ngsw-config.json` prefetches every
  `/*.js` of a release, and Angular's service worker keeps an old release for
  the clients still on it, so a client the worker serves normally finds its
  old chunks in the cache. It falls to the network, and gets the 404, when
  the old release's cache is gone (the browser evicted it, which Safari does
  after days without use, or the worker cleaned it up) or the worker runs
  degraded (a hash mismatch while installing a release). For the
  missing chunk it then marks the release broken and sends
  `UNRECOVERABLE_STATE`, which #3340's `pwa-updates.ts` already answers
  with a reload once the player is free.
- **Without the service worker.** A page the worker does not control (the
  first visit before `registerWhenStable:30000` registered it, a hard
  reload, a browser without service workers, site data cleared) asks the
  network for every chunk, and after a deploy gets 404.

What loads after start (audited for the approval's condition 1; Sentry
holds no stale-module event of `bacteria-wars` in the last 90 days, so the
audit is from the code):

- **Lazy routes** of the router (`/privacy`, `/impressum`, `/watch/:id`,
  `/admin` and the admin's own child routes; the game route `''` loads at
  start, from the same release as `index.html`). The browser rejects the
  `import()` with `TypeError: Failed to fetch dynamically imported module`
  (Chrome), `error loading dynamically imported module` (Firefox) or
  `Importing a module script failed.` (Safari); the router reports a
  `NavigationError`, the navigation stays where it was, and nothing tells
  the player.
- **`@defer` blocks** of the game lib, each loading a chunk when it first
  renders: the profile and the achievements screens
  (`bacteria-game.component.html`), the bacterium menu of the main menu
  and the help's film list. The profile and achievements screens and the
  help open long after start, so after a deploy their chunk is gone: none
  has an `@error` block, so the screen stays empty, and Angular hands
  `RuntimeError` `NG0750` (DEFER_LOADING_FAILED) to the `ErrorHandler`; a
  production build drops the browser's reason from it. This is the "app
  stops working" of the report: a screen of the game that shows nothing.
- **SDKs imported on demand** fail open and break nothing: the statistics'
  `firebase/analytics` and `firebase/app` (`@wolsok/shared-analytics`
  catches and drops the events), `firebase/remote-config` (the game lib's
  `firebase-connection.ts` catches and goes on without it) and the Sentry
  SDK (imported at start by `main.ts`). No web worker; the films
  (`/videos/**`) and fonts have stable names and fail open.

## Decisions

1. **Recover from a failed lazy route or `@defer` chunk with a guarded
   reload (option 1).** The game's router gets a navigation error handler
   (`withStaleBundleRecovery()`), and the game's `ErrorHandler`
   (`provideGameErrorHandler()`, which also reports to Sentry through
   `reportError` in place of `provideErrorReports`) sees the `@defer`
   failure. A stale-bundle error reloads the page at the navigation's
   target, or where the page is for a `@defer` block, which loads the new
   release's `index.html` and chunk names (through the worker's start check
   of #3340 where a worker serves the page). Reason: it covers both paths
   above with one rule, and the shell (`angular-examples`) already does
   exactly this for its remotes (`core/reload-on-stale-bundle.ts`).
2. **Share the shell's helper rather than copy it.** `isStaleBundleError`
   (which also knows `NG0750`) and `reloadOnStaleBundle` move from
   `apps/angular-examples/src/app/core/reload-on-stale-bundle.ts` into a new
   utils lib `@wolsok/utils-stale-bundle` (`libs/utils/stale-bundle`, tag
   `utils`, no Angular: it takes `{ error, url }`, which a router
   `NavigationError` is). The shell imports it from there, unchanged in
   behaviour. Its guard keeps the time of the last reload in the tab's
   `sessionStorage`, now through `readStored`/`writeStored` of
   `@wolsok/utils-browser-storage` (rule 11), which gets a `tabStorage()`
   accessor beside `deviceStorage()`.
3. **The loop guard is tested and fits the game's start.** One reload per
   guard time; a second stale-bundle failure inside it is a real error and
   stays one. The shell keeps 10 s (`RELOAD_GUARD_MS`); the game passes
   60 s (`STALE_RELOAD_GUARD_MS`, six times `START_UPDATE_WAIT_MS`), since
   its start alone may wait 10 s for the service worker and a shorter guard
   could expire before a chunk that is really missing fails again. No
   reload while offline (it would only lose the page) or where the guard
   cannot be written. A `NG0750` of a chunk that throws on evaluation (a
   bug, not a deploy) also reloads once; the guard keeps that to one per
   minute. The page's own URL is reloaded with `location.reload()`, since
   assigning a URL with a hash only jumps.
4. **No reload during play.** While a match (paused included) or a replay
   runs (`PlayInProgress`), the reload waits until the player is out of it,
   as the `unrecoverable` reload of #3340 does; it then reloads at the URL
   the failed navigation wanted.
5. **Keeping the old release's files on Hosting (option 3) is rejected.**
   Firebase Hosting serves exactly one release's files; keeping old chunks
   would need a deploy step that merges the previous release's files into
   the new one and a policy for when they go, for a gain the reload already
   gives.
6. **Service worker updates (option 2) stay as #3340 built them**:
   `VERSION_READY` offers the reload, `UNRECOVERABLE_STATE` forces it when
   the player is free, the start check reloads a reopened PWA or TWA into
   the new release. This issue adds nothing there.

## Non-goals

- movepath (wolfsoko-org/pushup-stats-service), a separate issue.
- Fewer renamed chunks per release (#3393).
- `pacetrainer` and `rollapolla-analog` (no service worker); `angular-examples`
  changes only by importing the moved helper.

## Acceptance

1. A tab on the old build whose navigation to a lazy route, or whose
   `@defer` block, fails on a missing chunk reloads there once and shows it
   from the new build.
2. A reopened installed PWA or TWA starts on the new build: covered by
   #3340's start check; the worker's `unrecoverable` and this handler cover
   a reopened client whose old cache is gone.
3. While a match or replay runs, the reload waits until it ended; spec'd.
4. Nothing loops: a second failure within 10 s, offline, or without a
   writable guard does not reload; spec'd in the shared lib.
5. A documented check reproduces it: the old build loaded, the new build
   deployed in its place, then a lazy route of the old build opened (see the
   PR's test notes: two `esbuild-e2e` builds served one after the other).
6. The shell still reloads on a stale remote bundle (its spec moved to the
   lib; `app-routing.ts` imports the lib).

## Open questions

None.
