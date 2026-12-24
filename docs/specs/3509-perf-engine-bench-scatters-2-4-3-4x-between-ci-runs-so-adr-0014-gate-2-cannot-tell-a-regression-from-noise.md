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
- **What helps.** Playing two copies of the engine in turn in one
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
- **Whole plays in turn are too coarse for the CI workers.** The first
  version of this PR timed them (9d038e980, run 51542139188, EPYC 7B13, 361
  s, 4 rounds). Equal engines came out `too noisy` on every fixture:
  golden-cpu -7.9% to +5.8%, golden-gpu-int -14.0% to +16.4%, heavy-cpu -5.4%
  to +6.6%. A play takes up to a second there, and the workers' speed seems
  to change faster.
- **Lockstep is fine enough.** A diagnostic on a CI worker (run 51545734606,
  EPYC 7B13) advanced two equal engines by 5 ticks at a time in turn, in 8
  processes. Taking per process the median of its plays' ratios, the
  processes' changes had a standard deviation of 0.5% (golden-cpu, 12 plays),
  1.1% (golden-gpu-int, 5 plays) and 1.9% (heavy-cpu, 5 plays, one process at
  -5.4%). With 3 plays per process on the last two it was 1.3% and 1.9%, and
  any 6 of the 8 processes gave a margin of at most 3.1%. Taking the fastest or
  the median time of each slice was no better overall; thread CPU time was
  no better than wall time.
- **The slowdown suspected in the issue's comment is not there.** The final
  bench with 31a8f98 (before #3502) as the reference and da2b24f's engine
  (after step 4) as the current one, on a developer machine, Node 26:

  | Fixture        | change |  95% interval  | verdict |
  | -------------- | -----: | :------------: | ------- |
  | golden-cpu     |  +0.3% | -1.0% to +2.0% | ok      |
  | golden-gpu-int |  +0.1% | -0.8% to +2.1% | ok      |
  | heavy-cpu      |  +0.0% | -3.6% to +2.2% | ok      |

## Decisions

1. **Compare with a reference engine, in lockstep, not with a loop.** The
   bench plays each fixture on a frozen copy of the engine and on the current
   one side by side: 5 ticks on one, 5 on the other, each first in turn. A
   play's ratio is the current engine's time over the reference's, setup
   included. This is remedy 1 of the issue with the calibration loop
   replaced: more plays interleaved with the loop would not help enough,
   since the loop and the engine do not slow alike.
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
5. **A process is one sample.** What is particular to a process (how V8 came
   to optimise the engines, the load order) is in all of its plays, so each
   process counts once, with the median of its plays' ratios (5 plays of
   golden-cpu, 3 of the others). A round is two processes, one per load order.
   The change is the median over the processes, minus 1.
6. **The bench measures its own noise (remedy 2).** The margin is half the
   width of the 95% confidence interval of that median, from the processes'
   order statistics, which assumes no distribution and takes six processes at
   least. Rounds repeat, from 3 up to 6, until every fixture's margin is at
   most 5%; settled fixtures sit out the later rounds. A fixture still above
   5% then reads `too noisy`, unless its whole interval lies above the fail
   threshold: such a slowdown is real however noisy the worker. The stop rule
   looks at the margin, never at the verdict, so it does not fish for a
   result.
7. **No pinned runner (remedy 3).** It costs money or a machine to maintain,
   would be a second kind of worker beside Nx Cloud's, and lockstep removes
   the reason for it. It stays the fallback if CI reports `too noisy` often.
8. **CI time.** The old bench took about 1.5 minutes; the table below has the
   new one's. The task runs alone on its worker as now, is cached and runs
   only when the engine or the bench changes.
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

## A slowdown on purpose

Every tick of the current engine was stretched by a fixed factor (a busy wait
in `MatchRun.advance`, not committed), three benches at once on a developer
machine, Node 26. The unchanged engine beside them read `ok` three times.

| Fixture        |        factor 1.22        |        factor 1.25        |
| -------------- | :-----------------------: | :-----------------------: |
| golden-cpu     | +22.6% (+20.6% to +25.3%) | +25.6% (+23.6% to +29.5%) |
| golden-gpu-int | +22.6% (+20.9% to +25.0%) | +25.7% (+24.2% to +28.1%) |
| heavy-cpu      | +24.0% (+20.8% to +29.1%) | +28.8% (+23.1% to +31.9%) |

All six read `slower: fails`.

This slowdown is computing time. Garbage of one engine can be collected in
the other's turn, since both share a heap, so a regression that comes from
allocating more is seen, but its size is less reliable and it may read
`too noisy`.

## Spread after, on CI

Six uncached runs of the target on this PR, all with the bench of 840b3dfa5
and equal engines on both sides, all on an AMD EPYC 7B13 with Node 26.15.1.
Run 1 is that commit's own; a rerun only replays Nx's cached table, so runs 2
to 6 were taken on commits that differ from 840b3dfa5 only in a scratch file
among the target's inputs, gone again before the merge. (A try with the cache
switched off, run 51555833112, left no table in the log.)

| Run             | golden-cpu             | golden-gpu-int         | heavy-cpu              |  time |
| --------------- | ---------------------- | ---------------------- | ---------------------- | ----: |
| 1 (51552952236) | -1.8% (-3.0% to +3.0%) | +1.1% (-1.9% to +3.9%) | +0.6% (-0.5% to +0.9%) | 126 s |
| 2 (51558904319) | +0.3% (-4.9% to +1.7%) | +0.3% (-1.5% to +1.0%) | +0.2% (-1.7% to +1.7%) | 138 s |
| 3 (51560195072) | +0.2% (-1.2% to +3.0%) | -0.3% (-1.8% to +0.7%) | -0.2% (-1.2% to +0.8%) | 106 s |
| 4 (51561306452) | -0.9% (-4.4% to +4.7%) | -0.1% (-1.6% to +1.6%) | +0.3% (-1.3% to +1.2%) | 115 s |
| 5 (51562618000) | -0.7% (-3.8% to +1.7%) | -1.1% (-1.8% to +0.1%) | -0.1% (-1.3% to +1.3%) | 105 s |
| 6 (51563761327) | -0.7% (-3.2% to +1.9%) | +0.4% (-0.8% to +2.4%) | -0.1% (-0.9% to +2.8%) | 104 s |
| `ok`            | 6 of 6                 | 6 of 6                 | 6 of 6                 |       |
| `too noisy`     | 0 of 6                 | 0 of 6                 | 0 of 6                 |       |

The same code used to scatter 2.4-3.4x between runs; the change now stays
within 1.8% of zero. Run 2 took 5 rounds, the others 3. No other CPU model
came up in these runs; #3507's table had one Intel Xeon among eleven.

## Open questions

- Whether a `too noisy` run passes or is repeated once the gate blocks is for
  the step that makes it block. This spec only makes the state visible.
