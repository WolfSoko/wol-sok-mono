# graphify — code knowledge graph for agents

[graphify](https://github.com/Graphify-Labs/graphify) (PyPI package `graphifyy`, CLI `graphify`) parses the repo with tree-sitter into a knowledge graph that agents query instead of grepping raw files. Code extraction (`graphify update .`, the hooks, `query`/`path`/`explain`) is local and deterministic — no LLM, no API key, nothing leaves the machine. The `/graphify` skill's full pipeline is different: it also extracts docs and other non-code files semantically, and with `GEMINI_API_KEY` or `GOOGLE_API_KEY` set it sends their content to Gemini without asking. In this repo, build the graph with `graphify update .`, and run `/graphify .` only knowingly, with those keys unset unless that upload is intended.

The setup mirrors the one in pushup-stats-service (its PR #779), added here by [#3318](https://github.com/WolfSoko/wol-sok-mono/issues/3318).

## Setup

```bash
uv tool install graphifyy==0.9.65   # or: pipx install graphifyy==0.9.65 (the vendored skill's version)
graphify update .                    # build graphify-out/ for the whole monorepo
```

`graphify-out/` is **gitignored** (machine-generated). Every clone builds its own graph; a fresh clone has none until `graphify update .` runs. CI and the cloud sessions' setup (`tools/claude-cloud/`) do not install the CLI.

## What is committed

| Path                                   | Purpose                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `.claude/skills/graphify/`             | Project-scoped `/graphify` skill (vendored from the package, version in `.graphify_version`)            |
| `CLAUDE.md` → `## graphify`            | Query-first rules for every Claude session (kept at the end of the file, where the installer writes it) |
| `.claude/settings.json` → `PreToolUse` | `graphify hook-guard` nudges toward `graphify query` before `Bash`/`Grep`/`Read`/`Glob` calls           |
| `.gitignore`                           | `graphify-out/` and `*.graphify-bak`                                                                    |

The hooks only emit a nudge when `graphify-out/graph.json` exists, and are wrapped in `command -v graphify … || true`, so machines and cloud sessions without the CLI see no hook errors. They set `GRAPHIFY_OUT="$CLAUDE_PROJECT_DIR/graphify-out"`, because `hook-guard` looks for the graph relative to the working directory, and a session that changed into a subfolder would otherwise get no nudge. Re-running `graphify claude install` drops both again — restore them before committing.

`AGENTS.md`, `.github/copilot-instructions.md` and `.gemini/` are separate files in this repo and carry no graphify rules.

## Usage

```bash
graphify query "how does a replay get verified on the server?"   # scoped subgraph for a question
graphify path "GameStateService" "MatchRun"
graphify explain "intSimulation"
graphify god-nodes --top 15                                       # architectural hubs
graphify update .                                                 # after code changes (AST only, incremental)
```

`graphify-out/GRAPH_REPORT.md` has god nodes, communities and surprising cross-module links for broad architecture reviews; `graph.html` is the interactive view.

## Upgrading

```bash
uv tool install --force graphifyy==<new version>
graphify install --project && graphify claude install --project
```

Re-running the installers rewrites the skill, the `## graphify` section in `CLAUDE.md` and the hooks in place; review the diff before committing.

**The vendored skill is locally hardened — an upgrade must keep that.** Upstream templates paste paths, questions, answers and graph labels straight into shell/Python source (command injection via `$(...)` or a stray `'`, and labels can come from cloned third-party repos). Our copy routes paths, questions, answers and node labels in its main templates through `GRAPHIFY_*` environment variables set via quoted heredoc (see "Safe substitution" at the top of `SKILL.md`), reads the Neo4j password from `NEO4J_PASSWORD` instead of argv, and lets the directed BFS fallback in `references/query.md` follow predecessors too. After an upgrade, re-apply those changes on top of the new upstream files (`git diff` against the previous skill commit shows them), put the `command -v graphify … || true` guard and the `GRAPHIFY_OUT` prefix back on both hooks, bump the pinned version above and `.graphify_version`, and restore the conditions in the `## graphify` section of `CLAUDE.md`.

**The hardening is not complete yet.** Some places still paste values into commands: the fast path's `graphify query "<question>"`, the community labels inside `python -c "…"`, `--whisper-model`, `graphify clone <url> --branch`, `--obsidian-dir`, the Neo4j/FalkorDB push URI and user, `--correction` and `--budget`. The copy stays byte-identical with pushup-stats-service until both are hardened together; until then, pass such values only from sources you trust.
