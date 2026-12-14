# utils-stale-bundle

Recovers a page from a lazily loaded bundle that a release removed: the
page still knows the old hashed file names, the server answers 404, and the
`import()` (a lazy route, a `@defer` block) fails.

- `isStaleBundleError(error)`: true for the browsers' errors of a missing
  module (Chrome, Firefox, Safari) and for Angular's `NG0750` of a `@defer`
  block whose chunk failed to load.
- `reloadOnStaleBundle({ error, url? }, deps?)`: for such an error, reloads
  the page at `url` (or where it is, without one) once, which loads the new release. A second failure
  within 10 s (or the `guardMs` a caller passes) stays an error, so nothing loops; nothing
  reloads offline or where the guard cannot be kept in the tab's
  `sessionStorage` (`tabStorage()` of `@wolsok/utils-browser-storage`). A
  router `NavigationError` fits its first parameter, so it works as
  `withNavigationErrorHandler(reloadOnStaleBundle)`.

- `openAnew(location, url?)`: loads `url` anew, or reloads the page for no
  URL or its own: assigning a URL with a hash would only jump to it.

Used by the shell (`angular-examples`, its remotes' bundles) and by Bacteria
Wars (`bacteria-game-remote`, its lazy routes and `@defer` chunks, #3405).

Run the specs with `npx nx test utils-stale-bundle`.
