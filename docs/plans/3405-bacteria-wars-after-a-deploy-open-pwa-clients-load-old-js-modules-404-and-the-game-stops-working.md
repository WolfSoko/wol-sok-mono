# Plan #3405: recover the game from stale chunks after a deploy

1. **`tabStorage()` in `@wolsok/utils-browser-storage`.** Files:
   `libs/utils/browser-storage/src/lib/stored.ts`, `src/index.ts`, `README.md`.
   Test first: `stored.spec.ts` (returns `sessionStorage`, `undefined`
   without a window or when access throws).
   Commit: `feat(utils-browser-storage): add tabStorage for the tab's sessionStorage`.
2. **New lib `@wolsok/utils-stale-bundle`.** `libs/utils/stale-bundle`
   (project `utils-stale-bundle`, tag `utils`, jest), alias in
   `tsconfig.base.json`. Move `isStaleBundleError`/`reloadOnStaleBundle`
   and their spec from the shell; the guard reads and writes through
   `readStored`/`writeStored`, the default storage `tabStorage()`; the
   parameter is `{ error, url }`. Spec adds the Firefox message. Shell's
   `app-routing.ts` imports the lib; its old files go.
   Commit: `refactor(utils-stale-bundle): share the stale bundle reload of the shell`.
3. **The game reloads on a stale chunk once the player is free.**
   `apps/bacteria-game-remote/src/app/stale-bundles.ts`:
   `StaleBundleRecovery` (waits for `playerFree()` of `pwa-updates.ts`,
   reloads through `RELOAD_PAGE`, which now takes a URL), `withStaleBundleRecovery()` (router
   feature) and `provideGameErrorHandler()` (logs, reports, recovers from a
   `@defer` failure); `app.config.ts` takes both, in place of
   `provideErrorReports`. Test first in `stale-bundles.spec.ts`: reloads at
   the target once; waits while a match runs; ignores other errors; a
   `NG0750` reloads where the page is.
   Commit: `fix(bacteria-game-remote): reload into the new release when a late chunk is gone`.
4. **Docs.** `CLAUDE.md` Native Federation bullet on the shell's reload
   names the lib, the game's line mentions the handler.
   In the commit of step 3.
5. **Check by hand** (PR test notes): two `esbuild-e2e` builds, the second
   with a changed privacy page, served one after the other on one port;
   open the game on the first, swap, click the privacy link: the page
   reloads and shows the new privacy page.
