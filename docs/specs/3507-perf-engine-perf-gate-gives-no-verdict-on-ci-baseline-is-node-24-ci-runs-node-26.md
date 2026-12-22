# #3507 Engine perf gate gives no verdict on CI: baseline is Node 24, CI runs Node 26

Issue: [#3507](https://github.com/WolfSoko/wol-sok-mono/issues/3507).

## Goal

`feat-shared-bacteria-engine:perf` (ADR 0014, gate 2) compares again on CI.
Since `.nvmrc` moved to Node 26 ([#3279](https://github.com/WolfSoko/wol-sok-mono/pull/3279),
2026-11-28), `tools/perf/engine-bench.mjs` finds a baseline measured on
`v24.21.0` and prints `no baseline for Node v26` for every fixture, so any
engine slowdown goes through unseen. The next steps of
[#3502](https://github.com/WolfSoko/wol-sok-mono/issues/3502) (combat and
movement, the hot loops) need a real verdict.

## Non-goals

- No engine code change.
- No change to the bench itself (thresholds, calibration, number of plays,
  per-CPU baselines). The scatter found below is
  [#3509](https://github.com/WolfSoko/wol-sok-mono/issues/3509); until it is
  solved the gate's verdict stays advisory (report-only).
- No change to ADR 0014: its "as built" lines record what phase 2 was built
  on; `CLAUDE.md` says what is in place.

## Findings

- The bench keeps one baseline for one Node major (`baseline.node`); it
  compares only when that major equals the running Node's. CI runs Node 26
  (v26.14.0 to v26.15.1 since 2026-12-04), so the baseline has to be a
  Node 26 one; nothing in the workspace runs the bench on Node 24 any more.
- The checksums, ticks and outcomes of the current baseline still hold on
  `main`: a local run on Node 24 (the baseline's major) after [#3504](https://github.com/WolfSoko/wol-sok-mono/pull/3504) reports
  `faster: lower the baseline` for all three fixtures, never
  `played differently`.
- Every `main` CI/CD run since 2026-12-04 was read (107 runs, the `perf`
  table of job `main`; runs that replayed the Nx cache repeat a table and
  count once). From c635594d1 (2026-12-06) until just before
  [#3504](https://github.com/WolfSoko/wol-sok-mono/pull/3504) nothing the CPU or integer simulation runs changed
  (`state/simulation/`, `match/`, `replay/`, `levels/`, `tools/perf/`: only
  the i18n move [#3441](https://github.com/WolfSoko/wol-sok-mono/pull/3441) and a lighthouse fix); those are the first
  10 measurements below. The 11th, 3a3589d3d, is [#3504](https://github.com/WolfSoko/wol-sok-mono/pull/3504) itself
  (step 1 of [#3502](https://github.com/WolfSoko/wol-sok-mono/issues/3502)): a refactor of the CPU simulation that keeps every
  checksum (the golden replay spec and the local bench above), whose ratios
  lie inside the spread of the 10 before it, and which is what `main` runs
  now. The 11 distinct measurements, Node 26, 10 on AMD EPYC 7B13 and 1 on
  an Intel Xeon:

  | run         | head      | CPU  | calibration ms | golden-cpu | golden-gpu-int |  heavy-cpu |
  | ----------- | --------- | ---- | -------------: | ---------: | -------------: | ---------: |
  | 47681231124 | c635594d1 | EPYC |           40.0 |      6.535 |         24.986 |     30.584 |
  | 48555498822 | 09e20f99d | EPYC |           36.1 |      5.922 |         20.194 |     25.544 |
  | 48563327703 | 85ea9d489 | EPYC |           53.0 |      8.457 |         20.741 |     37.043 |
  | 48971028139 | 91650be36 | EPYC |           34.2 |      8.940 |         37.709 |     44.940 |
  | 49007670560 | b9e2da096 | Xeon |           34.7 |      8.920 |         32.481 |     34.965 |
  | 49113839969 | a020a9407 | EPYC |           39.2 |     10.363 |         46.847 |     42.677 |
  | 49284479367 | ade16cc19 | EPYC |           36.1 |      6.466 |         63.700 |     49.404 |
  | 49527130057 | 548d81b35 | EPYC |           37.6 |     11.603 |         63.031 |     50.855 |
  | 49676257564 | 84939a940 | EPYC |           35.1 |      7.277 |         30.265 |     29.711 |
  | 49677993305 | 3593e349e | EPYC |           50.7 |      4.837 |         18.485 |     19.283 |
  | 50917806766 | 3a3589d3d | EPYC |           37.2 |      8.095 |         21.977 |     27.582 |
  | **median**  |           |      |                |  **8.095** |     **30.265** | **34.965** |

  The same code scatters 2.4x (golden-cpu) to 3.4x (golden-gpu-int) between
  runs, and the fixtures' ratios to each other are not stable within a run
  either (golden-gpu-int / golden-cpu from 2.45 to 9.85).

## Decisions

1. **Per-fixture median of those 11 `main` runs, not run 50926461391.**
   The issue proposes the ratios of run 50926461391 (13.182, 36.402,
   47.782). That run measured PR [#3506](https://github.com/WolfSoko/wol-sok-mono/pull/3506)'s head (step 2 of [#3502](https://github.com/WolfSoko/wol-sok-mono/issues/3502), not on
   `main`), whose golden-cpu lies above every `main` run; a baseline from it
   would let step 2 and the steps after it in unseen. The issue's trap (one
   worker 40% slow, take the fixtures' relation from one run) does not hold
   on this data: the relation between fixtures scatters as much as the
   level. A median over 11 runs of `main` (10 on unchanged simulation code,
   the last on step 1, which plays the same) is the least noisy level
   available without changing the bench, and each fixture's median is a
   real measured value. Taking step 1's run in and leaving step 2's out is
   no double standard: step 1 is on `main`, which the baseline describes;
   step 2 is not, and its PR is what the gate has to judge.
2. **One baseline for Node 26, replacing the Node 24 one.** The file holds
   one Node major and nothing runs the bench on 24 any more; `node` becomes
   `v26.15.1`, the version CI runs now (the major is all the bench reads).
   `balanceVersion` (7), checksums, ticks and outcomes stay as they are.
3. **The baseline change is one `perf(feat-shared-bacteria-engine): ...`
   commit**, the PR's squash commit, whose body names the source (the runs
   and the median). Spec and plan go into the same PR, as every end-to-end
   PR here does; `CLAUDE.md`'s line belongs to the change it describes.
4. **`CLAUDE.md`** (Performance Gates, phase 2): the baseline holds the CI
   workers' ratios on Node 26, the per-fixture median of several CI runs,
   since the ratios of runs on the same code scatter up to about 3.4x, and the verdict stays
   advisory until [#3509](https://github.com/WolfSoko/wol-sok-mono/issues/3509); a new baseline takes its ratios the same way.
   The paragraph's old "blocking after two weeks" goes: the two weeks ran
   out in November without a decision, and that issue now decides when
   it blocks.
5. **No tuning to this PR's own run.** A `slower` or `faster` verdict on the
   PR's CI run is the scatter of [#3509](https://github.com/WolfSoko/wol-sok-mono/issues/3509) and is reported, not fed back into the
   baseline. A `played differently` would mean the checksums differ on
   Node 26: then the work stops and the manager decides before any checksum
   changes.

## Acceptance

1. `feat-shared-bacteria-engine:perf` on this PR's CI run (Node 26) prints a
   verdict for `golden-cpu`, `golden-gpu-int` and `heavy-cpu` (`ok`,
   `slower: …`, `faster: …` or `played differently`), and no
   `no baseline for Node v26`.
2. The baseline change is a `perf(feat-shared-bacteria-engine): ...` commit
   of its own whose message says where the numbers come from.
3. `CLAUDE.md` names the Node version the baseline is measured on (26).
4. No fixture reports `played differently` on that Node 26 run (the
   checksums, ticks and outcomes hold there too, not only on Node 24); the
   PR quotes the table.
5. The engine's tests and `perf-inputs.spec.ts` stay green (the baseline is
   one of the bench inputs it lists).

## Open questions

- Whether the gate's thresholds (+10% warn, +20% fail) can work at all with
  this scatter is [#3509](https://github.com/WolfSoko/wol-sok-mono/issues/3509);
  this PR keeps the gate report-only, as it is.
