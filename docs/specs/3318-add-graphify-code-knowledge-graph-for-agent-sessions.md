# Spec: add graphify (code knowledge graph) for agent sessions

Issue: [#3318](https://github.com/WolfSoko/wol-sok-mono/issues/3318)

## Goal

Claude Code sessions in this repo use [graphify](https://github.com/Graphify-Labs/graphify) (PyPI `graphifyy`, CLI `graphify`): a local, AST-only knowledge graph of the code they query (`graphify query`, `path`, `explain`) before they grep or read files. The setup mirrors the one wolfsoko-org/pushup-stats-service has on main since its PR #779 (commit `d17505c3f9491d30d0187aed70bff3097e530665`), adapted to this repo.

## Non-goals

- Committing the generated graph (`graphify-out/`), git hooks or `graphify watch`.
- The hosted graphify.com product or any LLM/API-key backend.
- Installing the CLI in CI or in the cloud session setup (`tools/claude-cloud/`): sessions without it work as before.
- Other agents' instruction files (`AGENTS.md`, `.github/copilot-instructions.md`, `.gemini/`): this repo keeps them apart from `CLAUDE.md`; the issue asks for the Claude setup only.

## Decisions

1. **Vendor the skill byte for byte from pushup-stats-service**, not from a fresh `graphify install --project`: that copy is graphifyy 0.9.65 with the local shell-injection hardening (every dynamic value through `GRAPHIFY_*` env vars set via quoted heredoc, the Neo4j password from `NEO4J_PASSWORD`, the directed BFS fallback following predecessors). A fresh install would bring back the unpatched upstream templates.
2. **Hooks guarded with `command -v graphify >/dev/null 2>&1 && graphify hook-guard … || true`**, `timeout: 10`, matcher `Bash|Grep` → `hook-guard search`, `Read|Glob` → `hook-guard read`. They join the existing `hooks` object next to `SessionStart`; nothing else in `.claude/settings.json` changes. Without the CLI each hook exits 0 with no output.
3. **`## graphify` section at the end of `CLAUDE.md`**, where `graphify claude install` appends it, so a later re-run rewrites it in place instead of adding a second copy. Same rules as pushup-stats-service, with the link to `docs/graphify.md`.
4. **`docs/graphify.md`** adapted from pushup-stats-service: setup, what is committed, usage with examples from this repo, the upgrade trap (re-running the installers drops the `command -v` guard and the hardening; both must be restored). No size or timing numbers that were measured on the other repo.
5. **`.gitignore`**: `graphify-out/` and `*.graphify-bak`.
6. **oxfmt**: the vendored skill files are formatted like every other Markdown file in the repo (`nx format:write`); formatting changes no instruction in them. If oxfmt would change their content meaningfully, they go into `.oxfmtrc.json`'s `ignorePatterns` instead.

## Acceptance

- A1. With the CLI installed, `graphify update .` builds `graphify-out/` locally and the hooks call `graphify hook-guard search` / `read`.
- A2. Without the CLI, every hook exits 0 silently (no stdout, no stderr) and sessions work as before.
- A3. `graphify-out/` (and `*.graphify-bak`) is ignored by git.
- A4. The vendored skill keeps the hardening: no `$(…)` or `'…'` interpolation of user values; `GRAPHIFY_*` env vars and `NEO4J_PASSWORD` in place; byte-identical to the pushup-stats-service copy apart from formatting.
- A5. CI is unchanged and green.

## Open questions

- A1 cannot be run in this cloud session (no Python package installer allowed here). It is checked with a stub `graphify` on `PATH` that records its arguments; a real `graphify update .` run is left to the first local session that has the CLI.
