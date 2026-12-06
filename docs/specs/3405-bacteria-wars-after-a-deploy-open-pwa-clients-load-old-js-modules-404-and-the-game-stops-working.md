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

In both cases the failing request is a lazy route of the router
(`/privacy`, `/impressum`, `/watch/:id`, `/admin`; the game route `''` loads
at start, from the same release as `index.html`). The browser rejects the
`import()` with `TypeError: Failed to fetch dynamically imported module`
(Chrome), `error loading dynamically imported module` (Firefox) or
`Importing a module script failed.` (Safari); the router reports a
`NavigationError`, the navigation stays where it was, and nothing tells the
player. The game's other dynamic imports (`firebase/app` for the
statistics, `firebase/remote-config`, the Sentry SDK) run at start or fail
open, so they break nothing.

## Decisions

1. **Recover from a failed lazy route with a guarded reload (option 1).**
   The game's router gets a navigation error handler: a `NavigationError`
   whose error is a stale-bundle error reloads the page at the navigation's
   target URL, which loads the new release's `index.html` and chunk names
   (through the worker's start check of #3340 where a worker serves the
   page). Reason: it covers both paths above with one rule, and the shell
   (`angular-examples`) already does exactly this for its remotes
   (`core/reload-on-stale-bundle.ts`).
2. **Share the shell's helper rather than copy it.** `isStaleBundleError`
   and `reloadOnStaleBundle` move from
   `apps/angular-examples/src/app/core/reload-on-stale-bundle.ts` into a new
   utils lib `@wolsok/utils-stale-bundle` (`libs/utils/stale-bundle`, tag
   `utils`, no Angular: it takes `{ error, url }`, which a router
   `NavigationError` is). The shell imports it from there, unchanged in
   behaviour. Its guard keeps the time of the last reload in the tab's
   `sessionStorage`, now through `readStored`/`writeStored` of
   `@wolsok/utils-browser-storage` (rule 11), which gets a `tabStorage()`
   accessor beside `deviceStorage()`.
3. **The loop guard stays as it is and is tested.** One reload per 10 s
   (`RELOAD_GUARD_MS`); a second stale-bundle failure inside it is a real
   error and stays one. No reload while offline (it would only lose the
   page) or where the guard cannot be written. Bounded: at most one reload
   per failed navigation every 10 s, and the start check of #3340 reloads
   at most once per start.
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

1. A tab on the old build whose navigation to a lazy route fails on a
   missing chunk reloads at that route once and shows it from the new build.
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
