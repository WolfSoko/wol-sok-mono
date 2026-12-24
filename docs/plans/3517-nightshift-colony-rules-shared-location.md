# Plan for #3517: colony rules in a shared location

Spec: [`docs/specs/3517-nightshift-colony-rules-shared-location.md`](../specs/3517-nightshift-colony-rules-shared-location.md)

A pure move adds no behaviour to test first: the moved `colony-rules.spec.ts`,
the golden replay and the type check hold it.

1. **Move and imports**: cherry-pick the commit of #3518 (`colony-rules.ts`,
   `colony-rules.spec.ts`, `bacteria-simulation.ts`, `cpu/division.ts`,
   `cpu/movement.ts`, `grid/grid-war.ts`).
   Commit: `refactor(feat-shared-bacteria-engine): move colony rules to a neutral location`
2. **Doc comment** of `colony-rules.ts`: who shares the rules, wrapped like the
   rest. Commit: `docs(feat-shared-bacteria-engine): name who shares the colony rules`
3. **Checks**: the engine's `test`, `lint` and `typecheck-specs`,
   `nx format:check`, and a search for the old path.
4. **PR** with `Closes #3517`; close #3518 as superseded.
