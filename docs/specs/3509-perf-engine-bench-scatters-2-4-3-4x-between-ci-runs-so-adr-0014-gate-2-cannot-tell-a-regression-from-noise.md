# #3509 Engine bench scatters 2.4-3.4x between CI runs, so ADR 0014 gate 2 cannot tell a regression from noise

Issue: [#3509](https://github.com/WolfSoko/wol-sok-mono/issues/3509).

## Goal

`feat-shared-bacteria-engine:perf` gives a verdict that depends on the engine
and not on the worker: on unchanged simulation code it stays within the warn
threshold, or it says that the run was too noisy to judge.

## Non-goals

- No engine code change.
- The gate stays report-only. Making it block is a step of its own.
- No change to the fixtures or to the thresholds (+10% warn, +20% fail).

## Findings

- **The ratio to the loop does not hold still for the same code.** Over all
  Node 26 runs of golden-cpu on one 24-core developer machine it went from
  about 7 to 22, as on CI (4.8 to 11.6 in #3507's table). Load on the machine
  explains only a part: alternating idle runs with runs beside eight
  memory-heavy processes, the loop slowed from 50-51 to 56-58 ms, the play
  from 422-476 to 587-607 ms and the ratio rose from 8.4-9.3 to 10.1-10.4.
  That alone passes the warn threshold. What makes up the rest of the 2.4-3.4x
  was not found; the remedy below does not depend on knowing it. (The draft
  of this spec blamed load for all of it, from a comparison that mixed Node
  24 and Node 26.)
- **What cancels it.** Playing two copies of the engine in turn in one
  process and taking the median of the pairs' time ratios. Same code on both
  sides, 12 processes at once:

  | Fixture        | old ratio to the loop | paired ratio, 4 processes | load order: current last / first |
  | -------------- | --------------------: | ------------------------: | -------------------------------: |
  | golden-cpu     |             10.2-11.2 |               0.994-1.023 |                    1.017 / 1.005 |
  | golden-gpu-int |             38.0-44.5 |               0.983-1.040 |                    1.023 / 1.001 |
  | heavy-cpu      |             49.1-66.6 |               0.912-1.061 |                    1.041 / 0.956 |

- **What is left.** The engine loaded second can come out some 4% slower in
  one process (heavy-cpu above), so one process is not enough: the load
  order has to be swapped in a second one. With few pairs (11) under the
  heaviest load single processes were still up to 12% off, so a run must
  also know its own spread.
- **The slowdown suspected in the issue's comment is not there.** 31a8f98
  (before #3502) against da2b24f (after step 4), paired, both load orders, 4
  processes per fixture: golden-cpu 0.973-1.023, golden-gpu-int 0.989-0.999,
  heavy-cpu 0.989-1.017 (above 1 is slower). The split cost no more than this
  can resolve, about 2%.

## Decisions

1. **Compare with a reference engine, not with a loop.** The bench plays each
   fixture on a frozen copy of the engine and on the current one in turn. The
   change is the median of the pairs' ratios (current / reference) minus 1.
   This is remedy 1 of the issue with the calibration loop replaced: more
   plays interleaved with the loop would not help enough, since the loop
   and the engine do not slow alike.
2. **The reference is a committed bundle**, `tools/perf/engine-reference.txt`:
   the engine as the bench bundles it (about 350 KiB), its first line naming
   the commit it was built from. Weighed against building it from Git on the
   worker: the workers clone 50 commits deep, so an older reference would
   need the network, and Nx could not hash it. A file is an ordinary input of
   the cached target. The `.txt` ending keeps the generated code out of lint,
   format and the tsconfig check; the bench copies it to a temporary `.mjs`.
3. **A fixed reference, not the PR's base.** Against its base, a PR that
   costs 5% always passes, and ten of them cost 60%. Against a fixed
   reference the cost adds up until the gate sees it.
4. **`engine-baseline.json` goes.** Its ratios belong to the loop. Checksum,
   ticks and outcome are compared with what the reference plays in the same
   run, and both engines run on the same Node, so a Node major no longer
   needs a new baseline.
5. **Swapped load order, in processes of their own.** A round is two child
   processes, one per load order, with few pairs each (5 for golden-cpu, 3
   for the others). At least two rounds are played: a process can be off as a
   whole, which its own pairs do not show, while four processes show it as
   scatter between their pairs. All pairs are pooled.
6. **The bench measures its own noise (remedy 2).** The margin is half the
   width of the 95% confidence interval of the median, from the pairs' order
   statistics, which assumes no distribution. Rounds repeat until every
   fixture's margin is at most 5%, up to 6 rounds; settled fixtures sit out
   the later rounds. A fixture still above 5% then reads `too noisy`, unless
   its whole interval lies above the fail threshold: such a slowdown is real
   however noisy the worker. The stop rule looks at the margin, never at the
   verdict, so it does not fish for a result. The interval takes the pairs as
   independent, so it is somewhat too narrow when processes differ. In a
   simulation with a load-order effect of 2% each way, 4% scatter within and
   6% between processes, it held the true value in 83% of the runs, and 0.1%
   of the runs on unchanged code came out more than 10% off (1.2% with the
   first draft's 6 pairs and one round).
7. **No pinned runner (remedy 3).** It costs money or a machine to maintain,
   would be a second kind of worker beside Nx Cloud's, and pairing removes
   the reason for it. It stays the fallback if CI reports `too noisy` often.
8. **CI time.** Two rounds are 1.7 times the plays of the old bench by
   weight, six rounds 4.6 times; what that takes on CI is in the table below.
   The task runs alone on its worker as now, is cached and runs only when the
   engine or the bench changes.
9. **`--update` writes the reference** from the working tree and refuses while anything that shapes the bundle has uncommitted changes, since
   the commit it names would be wrong, and when the engine does not play the
   fixtures. The named commit can be one of the PR's own, which a squash merge
   keeps off `main`; GitHub keeps it under the PR (`refs/pull/<n>/head`). The command is `node tools/perf/engine-bench.mjs --update`.
   It is due when a change of play is intended (a `BALANCE_VERSION`), when a
   slowdown is accepted on purpose, and when a gain should be kept; never to
   quiet a verdict. Since a new reference resets the slowdown added up so
   far, it is a `perf(feat-shared-bacteria-engine): ...` commit of its own,
   and the PR body quotes the last table against the old reference and says
   why. While a PR changes the play on purpose, the bench reports
   `played differently` (which fails, once the gate blocks) with the change
   in time beside it, until that commit is in the PR.
10. **The first reference is `main`'s engine** at this branch's base,
    da2b24f.
11. **Both sides come out of one function** (`bundleEngine`: the same entry,
    options and esbuild), so only the engine's code differs. An esbuild
    update could change the current side's output alone; the reference is
    then rebuilt from the commit it names. For da2b24f a fresh bundle is
    byte for byte the reference.

## Acceptance

1. The spec names the remedy and why, with the spread before (above) and
   after (below, filled in from CI before the merge).
2. At least 5 uncached CI runs of the target on this PR, whose engine is the
   reference's: every fixture reads `ok` or `too noisy`, never `slower` or
   `faster`. Per fixture the spec counts both, with the intervals and the run
   times. If one reads `too noisy` in more than half of the runs, the manager
   decides before the merge.
3. An engine made slower on purpose, by a factor just above 1.2, reads
   `slower: fails`; the spec states the factor.
4. ADR 0014 and the performance paragraph of `CLAUDE.md` describe the
   reference, the margin and `too noisy`.
5. The verdict's rules are pure functions with tests (`npx nx test tools`);
   `perf-inputs.spec.ts` holds the reference and the new scripts as inputs.
6. The reference makes no project affected beyond those of any file in
   `tools/perf/`, and lint and format leave it alone.

## Spread after, on CI

To be filled in from this PR's runs.

## Open questions

- Whether a `too noisy` run passes or is repeated once the gate blocks is for
  the step that makes it block. This spec only makes the state visible.
