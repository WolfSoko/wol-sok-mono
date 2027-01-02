# #3563 BVH playground: report a fault of the camera jobs

## Goal

`BvhLab.lookAtRay` and `BvhLab.leaveTheWall`
(`libs/features/bvh-lab/src/lib/bvh-lab.ts`) turn every error into `null`, and
a comment says the next job will report it. It will not: a `failed` answer of
the worker rejects only its own task, so a fault of a `look` or `free` job is
never seen. Such a fault is to be handled like a fault of any other job.

## Non-goals

- No change to what the camera does: both methods still resolve to `null`
  after a fault, so `StageCamera` stays as it is.
- No change to the worker, its messages or the page's failure view.

## Decisions

1. **The fault goes through the lab's job loop.** The two methods run beside
   the loop (`work`, `nextJob`, `attempt`). They hand the error to it, and the
   loop's next job throws it. The draft
   [#3566](https://github.com/WolfSoko/wol-sok-mono/pull/3566) shows `failed`
   directly instead, which leaves two gaps:
   - While the loop is busy it goes on and overwrites `failed` with `tracing`
     or `ready`, so the fault is lost again.
   - While two variants are compared, a worker's fault drops side B and goes on
     with a new worker (`dropSideB`). A direct `failed` skips that recovery.
2. **A replaced or closed worker stays quiet.** `restart`, `dropSideB` and
   `destroy` reject the jobs in flight on purpose. The methods remember the
   worker they asked, and an error of another one than the current is ignored.
   A new worker also forgets a fault not yet thrown.
3. **The fault waits for a scene, not for a stage.** `attempt` gives up side B
   only once a scene is loaded, so a fault during a change of the renderer is
   thrown after the load. A stage without a size does not hold it back.
4. **The fault is thrown once.** The job clears it before throwing, so a path
   that recovers does not meet it again.
5. **One helper for an error's text.** `error instanceof Error ? error.message
   : String(error)` stands twice in the file; both become `messageOf(error)`.

## Acceptance

1. A fault of `look` and of `free` ends in `status: 'failed'` with the
   worker's message, and the call resolves to `null`.
2. The same holds when the fault arrives while a frame is being traced.
3. While comparing, the fault drops side B with the message in
   `compareProblem`, and the lab gets ready with a new worker.
4. A job in flight during `restart` or `destroy` reports nothing.
5. After a fault, `restart` leads back to `ready`.

Specs in `bvh-lab.spec.ts` check every point. A fault of these jobs cannot be
provoked on the page, so there is no e2e test.

## Open questions

None.
