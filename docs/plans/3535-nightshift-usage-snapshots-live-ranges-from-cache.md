# Plan for #3535: live usage ranges from the server only

Spec: [`docs/specs/3535-nightshift-usage-snapshots-live-ranges-from-cache.md`](../specs/3535-nightshift-usage-snapshots-live-ranges-from-cache.md)

1. **Fix and regression test**: cherry-pick the commit of #3537
   (`usage-snapshots.ts`, `usage-history.component.spec.ts`), and run the test
   once against the old source to see it fail.
   Commit: `fix(feat-lazy-bacteria-wars-admin): hold live usage ranges until the server answers`
2. **Tidy the spec**: `render()` can start from the cache, so the regression test drops its
   copy of the setup; add the case of a drawn range that goes offline.
   Commit: `test(feat-lazy-bacteria-wars-admin): render the usage history from the cache`
3. **Checks**: `test`, `lint`, `lint-templates` and `typecheck-specs` of
   `feat-lazy-bacteria-wars-admin`, `nx format:check`.
4. **PR** with `Closes #3535`; close #3537 as superseded.
