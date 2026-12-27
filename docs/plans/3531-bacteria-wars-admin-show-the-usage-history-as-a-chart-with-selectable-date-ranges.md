# Plan for #3531: the usage history as a chart

Spec: [`docs/specs/3531-bacteria-wars-admin-show-the-usage-history-as-a-chart-with-selectable-date-ranges.md`](../specs/3531-bacteria-wars-admin-show-the-usage-history-as-a-chart-with-selectable-date-ranges.md)

All in `libs/features/lazy/bacteria-wars-admin/src/lib/overview/` unless named,
each task test first.

1. **Ranges and slots**: `usage-history.ts` with its spec: the ranges, the
   window of one at a given time, and the points of a figure from the
   snapshots (hourly or daily highest, `null` where nothing is stored).
   Commit: `feat(feat-lazy-bacteria-wars-admin): usage history by date range`
2. **Geometry**: `usage-chart-geometry.ts` with its spec: the value axis' top
   and the line's path with its gaps.
3. **One chart**: `usage-chart.component.ts` with its spec: title, value, axis,
   line and marker of one figure.
4. **The history**: `usage-history.component.ts` with its spec: the range
   toggle, the listener per range, picking a time by pointer and keyboard, the
   notes on incomplete, empty and unreadable ranges. Texts in `i18n/en.ts` and
   `de.ts`, a UTC axis format in `admin-i18n.service.ts`.
   Commit with 2 and 3: `feat(feat-lazy-bacteria-wars-admin): usage charts`
5. **Swap**: `overview.component.*` shows it and loses the table, its query and
   their texts; ADR 0012 names the chart.
   Commit: `feat(feat-lazy-bacteria-wars-admin): show the usage history as charts`
6. **Checks**: the lib's test, lint, lint-templates and typecheck-specs, the
   production build of `bacteria-game-remote`, and screenshots of the running
   component on a phone and a desktop.
7. **PR** with `Closes #3531`, review by a fresh subagent, merge request.
