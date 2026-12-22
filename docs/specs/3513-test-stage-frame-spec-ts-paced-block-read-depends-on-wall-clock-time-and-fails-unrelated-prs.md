# #3513 stage-frame.spec.ts: the paced block read depends on wall-clock time

Issue: [#3513](https://github.com/WolfSoko/wol-sok-mono/issues/3513).

## Goal

`libs/features/lazy/bacteria-game/src/lib/stage/stage-frame.spec.ts` ›
'hands the fronts one paced read of the block counts, shared with the
minimap' gives the same verdict however slow the machine runs. CI run
51062429623 (PR [#3512](https://github.com/WolfSoko/wol-sok-mono/pull/3512),
which touches neither file) failed it with "expected 1 call of blockCounts,
received 2".

## Cause

`StageFrame` builds its paced reader with `PacedBlockSource.over(...)`,
which takes the default clock `() => performance.now()`
(`libs/features/bacteria-rendering/src/lib/arena/paced-block-source.ts`).
The spec reads `blockCounts()` twice through
`frame.scene.content(1).blockSource` and expects one read of the
simulation. Between the first read and the second lie two `content(1)`
calls and the instance checks; on a loaded CI agent that can take more than
`BLOCK_READ_MS` (100 ms), and the second call then reads the simulation
again, as the source is meant to.

## Non-goals

- No change to `PacedBlockSource`, `BLOCK_READ_MS` or how `StageFrame` and
  `ReplayScene` build their readers (the issue's non-goal). No production
  file changes, so the PR releases nothing.

## Decisions

- **The spec controls `performance.now`, not a clock injected into
  `StageFrame`.** `PacedBlockSource` already takes a clock; what reads the
  real one is `StageFrame` through `PacedBlockSource.over`. Threading a
  clock (a token or a parameter of `over`) through `StageFrame` would add
  production surface used by one spec and would change the rendering lib's
  and the game's production sources, so the next release would redeploy
  the game for a test fix. The lib's specs already pin the page's clock the
  same way (`haptics.service.spec.ts`, `evolution-feedback.spec.ts`:
  `jest.spyOn(performance, 'now')`, undone by `jest.restoreAllMocks()`).
- **Not `jest.useFakeTimers()`.** It would also fake `setTimeout`,
  `requestAnimationFrame` and friends for the `TestBed` setup and the
  stage's frame scheduling, which the spec does not mean to test.
- **The spec proves the clock is in control.** Beside the one read within
  the cadence, it moves the pinned clock well past the cadence (one second)
  and expects a second read. Without that, a later change that gave
  `StageFrame` a clock of its own would leave the spec green but on the
  real clock again.
- **The spy is scoped to the test that needs it** and undone in an
  `afterEach`, so the other tests of the file keep the real clock.

## Other specs that use `PacedBlockSource`

Each was read for an assertion that depends on how much real time passes
between two reads:

| Spec                                                                                                             | How it uses the source                                                                                                | Real clock matters?                                              |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `bacteria-rendering/.../paced-block-source.spec.ts`                                                              | constructs it with its own `now`                                                                                      | no: controlled clock already                                     |
| `bacteria-rendering/.../arena-content.spec.ts`                                                                   | `new PacedBlockSource(simulation)`; checks identity and the counts of one first read                                  | no: a first read always reads (`counts == null`)                 |
| `bacteria-rendering/.../arena-view.component.spec.ts`                                                            | `new PacedBlockSource(engine.simulation)` in its scene; the recording painter never reads it                          | no                                                               |
| `lazy/bacteria-game/.../replays/replay-viewer.component.spec.ts` (`ReplayScene` through `PacedBlockSource.over`) | checks the tick of the first read of a source, `null` while a seek plays on, and a new source after a seek or restart | no: each assertion is a source's first read or an identity check |

So `stage-frame.spec.ts` is the only one changed.

## Acceptance

- `stage-frame.spec.ts` drives `PacedBlockSource` through a controlled
  clock; no assertion in it depends on how much real time passes between
  calls.
- The spec passes with an artificial delay above 100 ms inserted between
  the two `blockCounts()` calls (checked by hand with a busy wait, then
  removed; result in the PR).
- The PR names each other spec that used `PacedBlockSource` on the real
  clock and what changed in it: the table above, none changed.
- `nx test feat-lazy-bacteria-game` (the stage spec's project), its
  `typecheck-specs`, `lint` and `format:check` stay green.

## Open questions

None.
