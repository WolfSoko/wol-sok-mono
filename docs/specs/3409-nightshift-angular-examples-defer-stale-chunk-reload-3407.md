# #3409 Shell: reload once when a `@defer` chunk a release removed is gone

Fixes #3407 in `angular-examples`, as #3405/#3406 did for the game (`apps/bacteria-game-remote/src/app/stale-bundles.ts`).

## Goal

A shell tab opened before a release loads its `@defer` blocks (side nav, toolbar, info page) after it. Their hashed chunks are gone, the block fails with `NG0750` and stays blank until the visitor reloads. The shell recovers by itself: it reloads the page once, where it is, as it already does for a lazy route (`withNavigationErrorHandler(reloadOnStaleBundle)` in `app-routing.ts`).

## Non-goals

- No `@error` blocks in the shell's templates: the reload brings the new release, an `@error` block would only show the failure.
- No change to `@wolsok/utils-stale-bundle` or `@wolsok/shared-error-reports`.
- No waiting for "the player is free" as in the game: the shell has no match to protect.

## Decisions

- **The `ErrorHandler` is the hook.** A `@defer` block without `@error` reports its failure only there (`RuntimeError(-750)`), so the shell's handler extends `ReportingErrorHandler` and calls `reloadOnStaleBundle({ error })` for an `isStaleBundleError` error (`core/stale-bundle-error-handler.ts`, `provideShellErrorHandler()`).
- **Installed in every build.** Before, `provideErrorReports(environment.sentry)` installed a handler in production only. Now the handler is always installed; `reportError` does nothing without a started SDK, so development still sends nothing, and the recovery can be seen in a dev build too.
- **The lib's default guard (10 s).** The shell's start does not wait for a service worker update as the game's does, so the default guard against a reload loop is enough. Its service worker serves an old release's chunks from its own cache, so a reload that still lands on the old release finds them; the router's recovery (`app-routing.ts`) has used the same guard since before this change.
- **Report, then reload.** The error still reaches Sentry in production before the reload, so a chunk that is really missing stays visible. A report made before the SDK finished loading can be lost to the reload; a chunk that is really missing fails again after it, inside the guard, and that failure is reported without a reload.

## Acceptance

1. An error whose message is the bare `NG0750` (the production form) reloads the page once.
2. A rejected `import()` ("Failed to fetch dynamically imported module") reloads the page once.
3. Any other error only logs (and reports in production), no reload.
4. A second stale chunk within the guard time does not reload again (lib guard, covered by its spec; the shell passes no options that would bypass it).
5. In production the error is still reported to Sentry (the handler stays a `ReportingErrorHandler`; see Decisions for a report the reload may cut); outside production nothing is sent.
6. `angular-examples` `test`, `lint`, `lint-templates`, `typecheck-specs` and the production `build` (with its budgets and checks) pass.

## Open questions

None.
