# Plan: add graphify (code knowledge graph) for agent sessions

Spec: [`docs/specs/3318-add-graphify-code-knowledge-graph-for-agent-sessions.md`](../specs/3318-add-graphify-code-knowledge-graph-for-agent-sessions.md)

One PR, one squash commit on `main`. Every task ends with `npx nx format:write` and its check.

1. **Vendor the skill.** Copy `.claude/skills/graphify/` (`.graphify_version`, `SKILL.md`, `references/*.md`) from pushup-stats-service at `d17505c3`. Check: `diff -r` against the downloaded copy is empty before formatting; `grep` finds `GRAPHIFY_` and `NEO4J_PASSWORD`.
2. **Hooks.** Add the two guarded `PreToolUse` entries to `.claude/settings.json`. Check (A2): pipe a sample PreToolUse JSON into each hook command with `PATH` lacking `graphify`; exit code 0, empty stdout/stderr. Check (A1 wiring): same with a stub `graphify` on `PATH`; the stub records `hook-guard search` / `hook-guard read`.
3. **Ignore the graph.** Add `graphify-out/` and `*.graphify-bak` to `.gitignore`. Check (A3): `git check-ignore graphify-out/graph.json x.graphify-bak`.
4. **Docs.** `## graphify` section at the end of `CLAUDE.md`; `docs/graphify.md` adapted to this repo.
5. **Checks and commit.** `npx nx format:check`, `npx nx affected -t lint,lint-templates` (nothing affected expected: no project files change). Commit `chore(tools): add graphify code knowledge graph for agent sessions`.
6. **PR, review, merge.** PR with `Closes #3318`, fresh-subagent review against the spec, acceptance results in the PR body, merge request, watch the `main` run.
