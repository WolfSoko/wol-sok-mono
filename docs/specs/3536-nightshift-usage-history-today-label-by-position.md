# #3536 Usage history: decide the open day by the clock

Issue: [#3536](https://github.com/WolfSoko/wol-sok-mono/issues/3536), a
nightshift finding from the dashboard
[#2111](https://github.com/WolfSoko/wol-sok-mono/issues/2111).

## Goal

A daily range (30 or 90 days) of the admin's usage history that stays open
past midnight UTC stops calling its newest day "(so far)" and stops saying
"Today is not over yet", without a reload.

## Cause

`UsageHistoryComponent.hasOpenDay` asks whether the newest recorded point is
the last one of the range. That holds only at the moment of the read: a daily
range is read once, so after midnight its last point is yesterday.

## Non-goals

- No new read at midnight. Daily ranges are read once on purpose (up to 2,160
  documents); "Reload" moves the window to the new day.
- No change to the hourly ranges, the texts or the charts' look.

## Decisions

- **Compare days, not positions.** The day is open when the newest recorded
  point begins the current UTC day. `usage-history.ts` gets `stepStart(time,
  step)`, which `usageWindow` uses too, so both round a time the same way.
- **The clock is a signal read again every minute.** The view is zoneless and
  `OnPush`, so only a signal updates it. One timer to the next midnight would
  need arming again each day and is late after the computer slept; a minute's
  delay does not matter on this page. The interval ends with the component.
- **An answer sets the clock with the time its points are built from.** Read
  at the start of the request instead, a read that spans midnight would show
  a closed day as open until the next tick.
- **Builds on draft PR
  [#3538](https://github.com/WolfSoko/wol-sok-mono/pull/3538).** Its commit is
  taken over; the shared rounding and the clock set by the answer are new. The
  new PR replaces it.

## Acceptance

1. A 30-day range left open past midnight UTC drops "(so far)" and "Today is
   not over yet" within a minute, without a new read.
2. Before midnight both texts stay, also after the clock ticked.
3. A read that starts before midnight and is answered after it shows neither
   text while its newest point is yesterday's; an answer that already holds a
   point of the new day shows both at once.
4. The charts draw their last day as open (dashed line or hollow dot) exactly
   while the texts show.
5. The interval is cleared when the component is destroyed.
6. `test`, `typecheck-specs`, `lint` and `lint-templates` of
   `feat-lazy-bacteria-wars-admin` are green.

## Open questions

None.
