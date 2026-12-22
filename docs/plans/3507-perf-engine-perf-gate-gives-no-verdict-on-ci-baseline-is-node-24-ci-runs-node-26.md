# Plan for #3507: Node 26 engine baseline

Spec: `docs/specs/3507-perf-engine-perf-gate-gives-no-verdict-on-ci-baseline-is-node-24-ci-runs-node-26.md`.

1. **Baseline** (`tools/perf/engine-baseline.json`): `node` → `v26.15.1`;
   ratios → the spec's medians (golden-cpu 8.095, golden-gpu-int 30.265,
   heavy-cpu 34.965); `balanceVersion`, checksums, ticks and outcomes
   unchanged. Test: `perf-inputs.spec.ts` (the baseline is a bench input)
   and the engine's specs stay green (`cd libs/features/bacteria-engine &&
   npx jest perf-inputs`); a local `node tools/perf/engine-bench.mjs
   --report-only` on Node 24 now prints `no baseline for Node v24`, which
   shows the major check reads the new file.
2. **CLAUDE.md** (Performance Gates, phase 2): "the baseline holds the CI
   workers' ratios on Node 26, the per-fixture median of several CI runs
   (the ratios of runs on the same code scatter up to about 3.4x), advisory until [#3509](https://github.com/WolfSoko/wol-sok-mono/issues/3509)" (replacing "blocking after two weeks"), and a new baseline takes its
   ratios from several CI runs' `perf` output the same way.
3. **Checks and commit**: `npx nx format:write`, lint of the touched
   projects; one commit
   `perf(feat-shared-bacteria-engine): Node 26 engine baseline from 11 main CI runs`
   with spec, plan, baseline and CLAUDE.md, its body naming the runs and the
   median. PR to `main` with `Closes #3507`.
4. **Verify on CI**: the PR's CI/CD run (the baseline is an input of
   `perf`, so it runs uncached) prints a verdict for all three fixtures and
   none `played differently`; record the table and the verdicts in the PR
   description (acceptance 1 and 4). A `slower`/`faster` verdict is the
   scatter of [#3509](https://github.com/WolfSoko/wol-sok-mono/issues/3509):
   report it, never tune the baseline to it; a `played differently` stops
   the work for the manager's decision.
