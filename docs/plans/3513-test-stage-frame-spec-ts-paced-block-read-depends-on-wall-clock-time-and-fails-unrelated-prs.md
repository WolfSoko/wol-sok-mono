# Plan: #3513 pin the clock in stage-frame.spec.ts

Spec: [docs/specs/3513-…](../specs/3513-test-stage-frame-spec-ts-paced-block-read-depends-on-wall-clock-time-and-fails-unrelated-prs.md).

## Task 1: show the flake (red)

- File: `libs/features/lazy/bacteria-game/src/lib/stage/stage-frame.spec.ts`
  (local only, not committed).
- Insert a busy wait of 150 ms between the two `blockCounts()` calls and
  run the spec: it fails with "expected 1 call, received 2", as on CI.

## Task 2: pin the clock (green)

- File: `stage-frame.spec.ts`.
- Move the test into a `describe('the paced block counts')` with
  `jest.spyOn(performance, 'now').mockImplementation(() => now)` in its
  `beforeEach` and `jest.restoreAllMocks()` in its `afterEach`.
- Keep the one-read assertion; add a second test step: the clock moved one
  second on, the next read reads the simulation again (2 calls).
- Run the spec with the busy wait of task 1 still in: green. Remove the
  busy wait, run again: green.
- Checks: `npx nx test feat-lazy-bacteria-game --testPathPatterns=stage-frame`,
  `npx nx run feat-lazy-bacteria-game:typecheck-specs`,
  `npx nx lint feat-lazy-bacteria-game`, `npx nx format:check` on the touched
  files (all with `NX_NO_CLOUD=true`).
- Commit: `test(feat-lazy-bacteria-game): pin the clock for the stage's paced block read (#3513)`,
  with spec and plan.

## Task 3: PR

- PR to `main`, `Closes #3513`, listing the other specs checked (spec's
  table) and each acceptance point with its result.
