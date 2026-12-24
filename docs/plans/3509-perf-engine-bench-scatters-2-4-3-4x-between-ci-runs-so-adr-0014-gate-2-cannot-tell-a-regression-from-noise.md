# Plan for #3509: a paired engine bench

Spec: `docs/specs/3509-perf-engine-bench-scatters-2-4-3-4x-between-ci-runs-so-adr-0014-gate-2-cannot-tell-a-regression-from-noise.md`.

1. **Verdict rules** (`tools/perf/paired-verdict.mjs`, test
   `tools/perf/paired-verdict.test.mjs`, test first): `pairedChange(ratios)`
   (median change and margin), `isSettled`, `verdictOf`. Cases: equal
   engines, +15%, +30%, −15%, wide scatter, wide scatter wholly above the
   fail threshold, too few processes, a different result, a fixture that does
   not play. Commit `feat(tools): verdict rules for the paired engine bench`.
2. **Bench** (`tools/perf/engine-bench.mjs`, new
   `tools/perf/engine-bench-round.mjs`): the parent bundles the current
   engine, unpacks the reference, starts the child processes round by round
   and reports; the child loads both in the given order, warms up and times
   the pairs, and measures the heap the current engine keeps. `--update`
   writes `tools/perf/engine-reference.txt`; `engine-baseline.json` goes.
   `perf` inputs in the engine's `project.json` and
   `perf-inputs.spec.ts` follow (test first: the spec names the new files).
   After the review the rounds moved into `tools/perf/bench-rounds.mjs` with
   tests of their own, which play stub engines in a real child process. After
   the first CI run (all `too noisy`) whole plays in turn became lockstep,
   5 ticks at a time, and a process one sample; a temporary diagnostic on CI
   chose the estimator.
   Commit `perf(feat-shared-bacteria-engine): compare the engine with a
   reference engine instead of a calibration loop`.
3. **Docs**: ADR 0014 (gate 2 and an "as built" entry), `CLAUDE.md`
   (phase 2 and the rule on milliseconds), the engine's `CLAUDE.md`. Commit
   `docs: how gate 2 handles noise`.
4. **Local proof**: same code quiet and under load, and an engine slowed on
   purpose (acceptance 3); not committed.
5. **CI proof**: PR, then the target at least 5 times uncached (re-runs of
   the PR's CI; a PR's token is read-only, so they do not replay a cached
   result); the table goes into the spec and the PR.
