# #3535 Usage history: draw a live range only from the server's answer

## Goal

The hourly ranges of the admin's usage history (`readSnapshots` with `live`)
hand on every `onSnapshot` result. With Firestore's persistent cache the first
one can come from the cache and hold only part of the range, offline or while
the owner switches ranges, and it is drawn as if it were the whole range. The
daily ranges avoid this with `getDocsFromServer`; the live ones shall draw
only what the server answered, too.

## Non-goals

- No timeout and no error for a live range offline: it stays at "loading"
  until the server answers, while a daily read fails with a "reload" button.
- No change to the daily read, the query or the charts.

## Decisions

1. **Skip snapshots with `metadata.fromCache`** in the live branch. Nothing is
   drawn before the server's first answer, and a range already drawn keeps its
   last server data when the connection drops.
2. **Listen with `includeMetadataChanges: true`.** Otherwise Firestore does not
   report a server answer equal to the cached one, and the range would stay at
   "loading". `firestore-game-social.ts` listens the same way.
3. **Take over PR #3537.** The nightshift run already built this fix, with a
   green CI and an approving review. Its commit is cherry-picked onto this
   ticket's branch, with the review's optional note applied: the regression
   test uses the spec's `render()` helper instead of a copy of its setup.
   #3537 is closed as superseded.

## Acceptance

- A live range draws nothing while only the cache has answered.
- It draws once the server confirms the result, even one equal to the cache.
- A range already drawn stays when a later snapshot comes from the cache.
- The regression tests fail without the fix; the project's specs, lint,
  `typecheck-specs` and format pass.

## Open questions

None.
