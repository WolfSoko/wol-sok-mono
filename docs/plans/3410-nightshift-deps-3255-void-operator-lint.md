# Plan #3410: Lighthouse config `$comment` without `void`

Spec: `docs/specs/3410-nightshift-deps-3255-void-operator-lint.md`.

1. **Fix** (done in PR #3414's commit `2712940`): `tools/perf/lighthouse-run.mjs` parses `lighthouse.json` into `collect` and runs `delete collect.$comment` in place of the destructure plus `void $comment;`. Commit `fix(tools): ...`.
2. **Spec and plan docs** (this file and the spec). Commit `docs(tools): ...`.
3. **Checks**: `npx oxfmt` on the touched files; `npx nx run-many -p tools -t lint,test,typecheck-tools`; oxlint 1.97.0 run type-aware on `tools/perf/lighthouse-run.mjs` with the workspace config; a node one-off comparing the old and new `collect` for the three apps' `lighthouse.json`.
4. **PR**: take #3414 out of draft, description with `Closes #3410` and the acceptance results.
