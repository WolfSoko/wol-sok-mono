# #3531 Bacteria Wars admin: the usage history as a chart with selectable date ranges

## Goal

The overview of `/admin` shows the usage history as a chart in place of the
table of the last 48 hours, and the owner chooses how far back it goes.

## Non-goals

- No change to what the functions store: hourly snapshots `adminStats/h_*`,
  kept 90 days. No daily aggregate, no longer retention.
- No new rule or index: the owner already reads all of `adminStats`, and a
  range on the single field `at` uses its default index.
- No free from/to date picker. The presets cover everything that is stored; a
  picker can follow if they turn out too coarse.
- The figures above the history (cards, "Refresh") stay as they are.

## Decisions

1. **Five small line charts, one per figure of the old table** (`online`,
   `playing`, `active24h`, `matchesRunning`, `replaysToday`), on the same time
   axis, each with a value axis of its own from 0. Active players and running
   matches differ too much in size for one axis, where the small figures would
   lie flat on the ground, and two axes in one chart mislead. The title above
   each chart names it, so one colour does for all.
2. **Ranges: 24 hours, 48 hours, 7 days, 30 days, 90 days**, in a
   `mat-button-toggle-group` above the charts. 48 hours stays the default, as
   today, and 90 days is all that is kept. The choice is not stored.
3. **Up to 7 days one point per hour, 30 and 90 days one point per UTC day: the
   day's highest hourly value**, said so above the charts. 90 days are 2,160
   hours on a chart a few hundred pixels wide, and "stored today" falls back
   to 0 every midnight, so its hours would only draw a saw. Its daily highest
   is (up to the last hour) the day's total. Times are UTC, as in the table
   and as the functions count a day. The day ranges cover whole days, today
   included.
4. **The time axis always spans the chosen range.** A missing hour or day breaks
   the line instead of being drawn as 0 or bridged, and a lone point shows as a
   dot. Where the first snapshot is later than the range's start, a line says
   from when on there are snapshots. A range without any says so, and
   so does a failed read, which today only reaches the console.
5. **Reading values:** pointing at a chart, touching it, or the arrow keys pick
   a point in time, marked in all five charts at once. The line above them
   names the time and each chart's head its value then. With nothing picked they
   show the newest snapshot. The charts are one `role="slider"`, whose value
   text speaks the time and all five figures, so no table is needed for screen
   readers or the keyboard. A `mat-slider` would be a sixth control beside the
   charts, while here the charts themselves are what is moved along.
6. **Plain SVG, no chart library.** Angular Material has no charts, and Vega
   (used by angular-examples) is several hundred kB for five lines. The
   geometry and the slots are pure functions with specs.
7. **Query by time, not by count:** `where('at', '>=', start)`, newest first.
   `limit(49)` alone would reach past the range when hours are missing. The hourly
   ranges stay live as before, with a limit that keeps a page left open from
   collecting more than the range holds, and a range change ends the old listener. The
   daily ranges are read once per choice (condition of the approval): up to
   2,160 reads, which an open page would repeat on every reconnect. They come
   from the server only, since offline the cache would pass for the whole
   range, and "Reload" reads them again (as it does after a failed read).
8. **Today is marked as incomplete** on the daily ranges (condition of the
   approval): the line to it is dashed (a hollow dot after a gap), its date says "so far", and the note
   above the charts explains both.
9. **The charts have titles of their own** ("Online", "Replays stored that
   day"): "Online now" and "Stored today" would be wrong for a past day.

## Acceptance

- `/admin` shows the usage history as charts; the hourly table is gone.
- The owner can switch between the five ranges, and the charts show the
  snapshots of the chosen one (as daily highest for 30 and 90 days).
- Missing hours show as gaps; an incomplete, empty or unreadable range says so.
- Values can be read by pointer, touch and keyboard, in English and German.
- The charts fit a phone (360 px) and a desktop without scrolling sideways.
- The admin stays out of what every visitor loads, and the app's production
  build keeps its budgets.

## Open questions

None.
