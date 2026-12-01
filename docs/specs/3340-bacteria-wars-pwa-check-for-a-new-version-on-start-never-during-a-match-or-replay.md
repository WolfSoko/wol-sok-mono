# Bacteria Wars PWA: check for a new version on start, never during a match or replay (#3340)

## Goal

When the installed game (Android app or PWA) starts after a release, it lands in the new release.
While a match or a replay runs, nothing asks to update and nothing reloads.

## What happens today (the cause)

The cause was found in a local release simulation: release A was built and served the way Firebase Hosting serves it
(the same caching headers, old files gone after a deploy), installed in Chromium through two starts, then release B was "deployed"
and the app started again (`/?source=twa`, as the Android app launches it).

1. **A start after a release never asks for the new version; it runs the old one.** Angular's service
   worker answers the start navigation from its cache, which holds the last release it installed. It looks for a newer
   release only when the start's fetches have gone quiet ("check-updates-on-navigation" in its idle queue), and the
   app itself only checks every hour (`pwa-updates.ts`). In the simulation, start 1 after the deploy ran release A
   (`main-UHUT5TGU.js`) and only start 2 ran B (`main-CSISXZFY.js`). This explains the "does not load the newly
   released PWA" part every time.
2. **That old start shares the line with the new release's download.** Once the service worker sees the new release,
   it downloads every changed file before the release counts as installed. The version bump of a release alone changes
   about **3.1 MB** of scripts (A→B: one text and `version.json` changed). On a mobile line that download runs during
   the game's own start.
3. **An interrupted download degrades the service worker: the following starts skip the cache.** If one file of
   the download fails (a flaky mobile line, a CDN edge that is not up to date yet), Angular's `checkForUpdate` sets
   the driver to `EXISTING_CLIENTS_ONLY`. Every new start served by that worker then fetches index.html and every
   script from the network instead of the cache. In the simulation, with one file of B failing and then a line of
   300 ms latency and about 100 KB/s, the next start took **10 s before Angular even began** (0.5 s from the cache).
   The splash shows all that time and the old release keeps running.

Together: after a release, the app shows its loading screen for a long time while the old version, the download of
the new one and, after a failed download, uncached fetches compete for a weak mobile line. On top of that, the old
release runs against the Firestore rules, database rules and functions deployed with the new one.
**A permanent hang (a loading screen that never goes) was not reproduced**: in every simulated case the old or the new release came up
in the end, and the page's own 20 s fallback (`index.html`) takes its loading screen away anyway. The fix
removes all three causes above. The native splash of the Android app (TWA) was not tested: it needs a device.

## Decisions

1. **Check on start, before the game starts.** An app initializer in `pwa-updates.ts` asks the service worker for a
   new release (`SwUpdate.checkForUpdate`) while the loading screen shows, before the router loads the game. The
   page must be under the service worker's control (`navigator.serviceWorker.controller`). Without control (the first
   visit, no service worker), there is no check: `checkForUpdate` would wait for a worker that registers only once the
   app is stable. The router's blocking first navigation waits for `LOCATION_INITIALIZED`, which the check provides,
   so the game's routes load only once the check settled.
   - New release installed → reload the page once (its navigation gets the release the worker installed last, so no
     `activateUpdate()` is needed). The reload keeps the address, so the
     Android app's `#play-games=` code, which the game takes only after the initializer, survives it.
   - The page the start reloaded carries a mark in its history entry's state (`START_RELOAD_MARK`), which a reload
     keeps and a new start does not have: that page asks nothing, so a start reloads at most once (manager's
     condition on approval).
   - No new release, offline, or the check fails → the game starts as it is.
   - **The check waits at most 10 s** (`START_UPDATE_WAIT_MS`). On a line too slow for a 3 MB download, the installed
     release starts after that, and the download goes on in the background (decision 3). 10 s stays well below
     the loading screen's 20 s fallback.
   - Reason: the player asked for the new release on start, and the start is the only moment no match runs. Doing it
     before the game loads means the old release never talks to the new backend, and the game's start no longer competes
     with the download.
2. **No reload loop.** The start reloads only when `checkForUpdate` reports a release the worker did not know. After the
   reload, the worker serves exactly that release to the new page, so the next check reports nothing new.
   The mark of decision 1 makes it certain: the reloaded page does not check again.
3. **During a match or a replay nothing interrupts.** A root service in the game lib, `PlayInProgress`, holds a flag
   while a match is on (`HudState.running`: playing, counting down or paused) or a replay viewer is open (the replay
   screen after a match, "My matches", the public `/watch` page). The app's update code waits for it to clear before it:
   - offers the reload (the existing snackbar) for a release that became ready during the session (the hourly check,
     or a start check that ran past its 10 s);
   - reloads after `UNRECOVERABLE_STATE` (a cache the worker can no longer serve). Until then the game runs from what
     it has loaded. Today that reload interrupts a running match.
     The snackbar stays an offer outside a match: the player picks the moment, as today.
4. **The hourly check stays** for a game left open for days. A release it finds is handled as in decision 3.
5. **Start scripts stay small (#3331).** The start check is a few lines in the app's existing `pwa-updates.ts`.
   `PlayInProgress` is one small class in the game lib, exported from its index, which the app's start already
   imports. Nothing new goes into `index.html`. The `allScript` budget is checked by the production build.

## Non-goals

- The native splash of the Android app (TWA) and the Android project itself: unchanged.
- Making releases change fewer files (the 3 MB of one version bump): a topic of its own, raised as a follow-up.
- Changing the service worker's caching groups (`ngsw-config.json`) or Firebase Hosting headers.
- The shell (`angular-examples`): it has a service worker of its own and loads the game's routes without
  `providePwaUpdates`. `PlayInProgress` is set there too, but nothing reads it.

## Acceptance

1. After a new release, a start of the installed app loads the new release on that same start, with one reload
   behind the loading screen (local release simulation: A installed, B deployed, start 1 ends on B's `main-*.js`).
2. The start reloads at most once. Start 2 after the deploy does not reload. Unit test: no new release → no reload.
3. Without a new release, offline, or without service worker control, the start does not reload and waits for no
   check (unit tests; offline and uncontrolled: no wait).
4. A start check slower than 10 s lets the game start. The release found later is offered as in 5.
5. While a match runs (paused too) or a replay viewer is open, a ready release is not offered and an unrecoverable
   state does not reload. Once the match ends or the viewer closes, the offer shows, or the page reloads (unit tests
   on `providePwaUpdates` with a `PlayInProgress` held and released; lib specs that the stage holds it while
   `running()` and the replay viewer while it is open).
6. The production build of `bacteria-game-remote` stays within its budgets (`allScript` of #3331).
7. The spec names the cause it found (above).

## Open questions

- Is 10 s the right cap for the start check? Longer means more starts land on the new release, at the cost of a
  longer loading screen on slow lines when a release is due.
- While the start check downloads a release, the service worker's own update check (scheduled by the start navigation,
  run once its fetches are idle for 5 s) can start a second download of the same release, since the first is not
  installed yet. Not seen in the release simulation (fast line: one reload at 5 s; slow line: the offer came once the
  download ended). If it shows on devices, the check could be asked for only after the worker's own one.
