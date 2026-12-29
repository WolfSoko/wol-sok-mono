# Plan: #3536 decide the open day of the usage history by the clock

Spec: [docs/specs/3536-…](../specs/3536-nightshift-usage-history-today-label-by-position.md).
All files are in `libs/features/lazy/bacteria-wars-admin/src/lib/overview/`.

## Task 1: take over the fix of #3538

- Cherry-pick `fa4395def`: the minute clock, the comparison in `hasOpenDay`
  and the spec of a view left open past midnight.

## Task 2: a read that spans midnight (test first)

- `usage-history.component.spec.ts`: a read answered after midnight shows
  neither text while its newest point is yesterday's and both at once when it
  holds the new day's (red), the charts' open end goes with the texts, the texts stay while the day runs, and destroying the
  component clears the interval.
- `usage-history.component.ts`: the answer sets the clock with the time its
  points are built from (green).

## Task 3: one rounding

- `usage-history.ts`: `stepStart(time, step)` replaces `utcDayStart`, and
  `usageWindow` uses it; `usage-history.spec.ts` covers its boundaries.

## Task 4: PR

- Run the lib's `test`, `typecheck-specs`, `lint`, `lint-templates` and the
  format check.
- PR to `main`, `Closes #3536`, with each acceptance point and its result.
- Close #3538 as replaced, once the draft's approval covers it.
