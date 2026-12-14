# graphify — code knowledge graph for agents

[graphify](https://github.com/Graphify-Labs/graphify) (PyPI package `graphifyy`, CLI `graphify`) parses the repo with tree-sitter into a knowledge graph that agents query instead of grepping raw files. Code extraction (`graphify update .`, the hooks, `query`/`path`/`explain`) is local and deterministic — no LLM, no API key, nothing leaves the machine. The `/graphify` skill's full pipeline is different: it also extracts docs and other non-code files semantically, and with `GEMINI_API_KEY` or `GOOGLE_API_KEY` set it sends their content to Gemini without asking. In this repo, build the graph with `graphify update .`, and run `/graphify .` only knowingly, with those keys unset unless that upload is intended.

The setup mirrors the one in pushup-stats-service (its PR #779), added here by [#3318](https://github.com/WolfSoko/wol-sok-mono/issues/3318).

## Setup

```bash
uv tool install graphifyy==0.9.123   # or: pipx install graphifyy==0.9.123 (the vendored skill's version)
graphify update .                    # build graphify-out/ for the whole monorepo
```

`graphify-out/` is **gitignored** (machine-generated). Every clone builds its own graph; a fresh clone has none until `graphify update .` runs. CI and the cloud sessions' setup (`tools/claude-cloud/`) do not install the CLI.

## What is committed

| Path                                   | Purpose                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `.claude/skills/graphify/`             | Project-scoped `/graphify` skill (hardened copy of speed-dev's, version in `.graphify_version`)         |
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

## The vendored skill

`.claude/skills/graphify/` is byte-identical with wolfsoko-org/speed-dev's ([#3322](https://github.com/WolfSoko/wol-sok-mono/issues/3322)); wolfsoko-org/pushup-stats-service matches too once it copies speed-dev's #395 (it still holds the state of #394). It is graphifyy 0.9.123's Claude skill, locally hardened and patched in speed-dev (its PRs #394 and #395), copied here from speed-dev commit `ad29ab50472838332b3e2aed00fb82612959afb4` (the merge of #395):

- **No dynamic value reaches shell or Python source.** Paths, questions, answers, labels (as JSON), the Obsidian folder, clone URL, branch and folders, push URI and database user, the Whisper model, `--correction` and the spec path go through `GRAPHIFY_*` environment variables, set from a quoted heredoc whose terminator `GRAPHIFY_EOF_NONCE` gets fresh random hex per call, and Python reads them through `os.environ` (see "Safe substitution" at the top of `SKILL.md`). `GRAPHIFY_BUDGET` must be a positive integer, `GRAPHIFY_MODE` `bfs` or `dfs`, clone URLs start with `https://github.com/`; passwords come only from `NEO4J_PASSWORD`/`FALKORDB_PASSWORD`.
- **Upstream logic gaps are patched:** invalid chunk files are set aside, `--update` after a deleted source passes the shrink guard, the query fallbacks match short terms at word starts, prefer exact labels, keep edges between seeds, print `source_location` and follow incoming edges on directed graphs, multi-repo builds get one `graphify-out/` per clone, a PDF or image counts as read when it reports any coverage, and Step 1 upgrades a graphifyy older than `.graphify_version`.
- **Cut:** upstream's "Graphify Cloud (hosted)" section, which has the agent suggest an external sign-up.

`.oxfmtrc.json` ignores the folder, since `nx format:write` would rewrite its Markdown. `tools/ci/graphify-skill.test.mjs` (`npx nx test tools`) pins the folder checksum, the version above, that ignore and both hooks; every file it reads matches an input of `tools:test`, so in Nx's legacy affected mode, the default of Nx 23, a change to one makes `tools` affected and `nx affected -t test` runs it (the test asserts that coverage, #3436). The checksum, as the other repos compute it:

```bash
(cd .claude/skills/graphify && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum)
# 44100dcdadf1d84f28a8ae6bcb3de9a1baba38c2cc23d83ce151cb19c558a981  -
```

## Upgrading

Change the skill in one repo (speed-dev, so far), then copy the folder byte for byte into the other two and pin the new checksum in each. An upgrade there:

```bash
uv tool install --force graphifyy==<new version>
graphify install --project && graphify claude install --project
```

Re-running the installers rewrites the skill, the `## graphify` section in `CLAUDE.md` and the hooks in place: re-apply the hardening and patches above on top of the new upstream files (`git diff` against the previous skill commit shows them), drop the Graphify Cloud section again, put the `command -v graphify … || true` guard and the `GRAPHIFY_OUT` prefix back on both hooks, bump the pinned version above and `.graphify_version`, and restore the conditions in the `## graphify` section of `CLAUDE.md`.
