# #3410 tools: drop the Lighthouse config `$comment` without a `void` operator

Seen on #3255 (non-major deps bump, oxlint 1.95.0 → 1.97.0): `tools:lint` fails with `typescript(no-meaningless-void-operator)` at `tools/perf/lighthouse-run.mjs:34:1` on `void $comment;`.

## Goal

`tools/perf/lighthouse-run.mjs` passes `tools:lint` with the current oxlint (1.95.0) and with the bumped one (1.97.0), so #3255 no longer fails on it. The config handed to `lhci autorun` stays exactly the same.

## Non-goals

- The Lighthouse/remote budgets #3255 also fails on: not in scope (the issue says so).
- No change to dependencies, `.oxlintrc.json` or any app's `lighthouse.json`.
- No inline `oxlint-disable` for the rule.

## Decisions

- **`delete collect.$comment` on the parsed object.** The script destructured `$comment` only to keep it out of `collect`, then voided the unused binding so `no-unused-vars` stayed quiet. Parsing into `collect` and deleting the key says the intent directly, needs no unused binding and no `void`. The object is a fresh `JSON.parse` result owned by this script, so the mutation reaches nothing else.
- **Not `const { $comment: _, ...collect }`.** It relies on `no-unused-vars` ignoring an underscore name or rest siblings, which `.oxlintrc.json` does not configure explicitly; the `delete` needs no lint option.
- **No new unit test.** The script runs its work at module load (reads `process.argv`, spawns `lhci`), so a test of two lines would need the script split into a module first. The lint rule itself is the check that matters here, run against both oxlint versions; the behaviour is covered by the acceptance point that compares the produced config.
- **Builds on the nightshift draft PR #3414** (commit `2712940`), which already holds the change and an APPROVE review.

## Acceptance

1. `tools/perf/lighthouse-run.mjs` contains no `void` statement; no other `void <name>;` statement exists in the workspace's JS/TS sources.
2. `npx nx lint tools` passes with oxlint 1.95.0 (current main).
3. oxlint 1.97.0 (the #3255 version), type-aware with the workspace `.oxlintrc.json`, reports no `no-meaningless-void-operator` for `tools/perf/lighthouse-run.mjs`.
4. For each app's `lighthouse.json` (`angular-examples`, `portfolio`, `rollapolla-analog`), the `collect` object the script builds is identical before and after: every key but `$comment`.
5. `npx nx test tools` and `npx nx typecheck-tools tools` pass.

## Open questions

None.
