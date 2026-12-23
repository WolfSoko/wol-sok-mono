# Plan #3502 step 3: weapon strikes and combat

Spec: the "Step 3" section of `docs/specs/3502-…-movement.md`. The paths are
under `libs/features/bacteria-engine/src/lib/state/simulation/`. Before each
commit: run the engine's Jest (`cpu/`, then all of it in the background),
type-aware oxlint on the engine, `npx tsc -p libs/features/bacteria-engine/tsconfig.spec.json --noEmit` and oxfmt.

1. **`cpu/weapon-strikes.ts` + spec.** Write the spec first: effects of each
   weapon over two colonies, a phage strike with a pinned `random`. Then
   move `WeaponHits`, `HIT_LISTS`, `weaponHits`, `strikePhages` and
   `effectDivideFactor` over, with the hit lists still owned by the root.
   Commit `refactor(feat-shared-bacteria-engine): move the CPU weapon strikes
   into cpu/weapon-strikes`.
2. **`cpu/combat.ts` + spec.** Write the spec first: a hand-made grid built
   by `buildGrid`, two colonies, hand-set energies, and a balance with round
   numbers. Then move `runCombat`, `strongestEnemy`, `applyCaptures` and
   `clearDeaths` with the same loops. The root's `runCombat()` and
   `applyCaptures()` become one-liners. Commit `refactor(...): move the CPU
   combat into cpu/combat`.
3. **Verify.** Run the full engine Jest (the golden replay included) and the
   CPU bench (all phases). Run `node --expose-gc tools/perf/engine-bench.mjs --report-only` three times
   each on `main` and on the branch, alternating, and tabulate the medians.
4. **PR** "Part of #3502" with the three-run perf table. Then a review by a
   fresh subagent. Quote CI's `perf` lines of the head in the merge request.
