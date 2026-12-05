# graphify reference: GitHub clone and cross-repo merge

Load this when the user passed one or more `https://github.com/...` URLs, or named several local subfolders to merge into one graph.

URLs, branches and folders are dynamic values: set them per "Safe substitution" in `SKILL.md` (lists with `mapfile`, one value per line). The `case` lines refuse anything but a `https://github.com/` URL before it reaches git; rewrite an `http://github.com/` URL to `https://` first.

### Step 0 - Clone GitHub repo(s) (only if a GitHub URL was given)

**Single repo** (`GRAPHIFY_URL`, and `GRAPHIFY_BRANCH` only if a branch was given):
```bash
case "$GRAPHIFY_URL" in https://github.com/*) ;; *) echo "error: only https://github.com/ repositories can be cloned" >&2; exit 1 ;; esac
# graphify clone prints progress lines first; the clone path is its last line.
GRAPHIFY_REPO_DIR=$(graphify clone "$GRAPHIFY_URL" ${GRAPHIFY_BRANCH:+--branch "$GRAPHIFY_BRANCH"} | tail -n 1)
[ -d "$GRAPHIFY_REPO_DIR" ] || exit 1
printf '%s\n' "$GRAPHIFY_REPO_DIR"
# Use the printed path as the scan path (GRAPHIFY_INPUT_PATH) for all subsequent steps
```

**Multiple repos (cross-repo graph):**

The skill pipeline writes its outputs to `graphify-out/` in the current working directory, so running it once per repo would make every repo share, and clobber, the same folder. Build each clone with the CLI instead, which places `graphify-out/` *inside* the clone, then merge:

```bash
mapfile -t GRAPHIFY_URLS <<'GRAPHIFY_EOF_NONCE'
<one https://github.com/... URL per line>
GRAPHIFY_EOF_NONCE
graphs=()
for url in "${GRAPHIFY_URLS[@]}"; do
  case "$url" in https://github.com/*) ;; *) echo "error: only https://github.com/ repositories can be cloned: $url" >&2; exit 1 ;; esac
  dir=$(graphify clone "$url" | tail -n 1)   # clones into ~/.graphify/repos/OWNER/REPO; the path is the last line
  # One repo that fails (a clone error, docs without an LLM key) must not cost the others.
  if [ -d "$dir" ] && graphify extract "$dir"; then   # writes the clone's own graphify-out/graph.json
    graphs+=("$dir/graphify-out/graph.json")
  else
    echo "warning: no graph for $url; left out of the merge" >&2
  fi
done
mkdir -p graphify-out
case ${#graphs[@]} in
  0) echo "error: no repo produced a graph" >&2; exit 1 ;;
  1) cp "${graphs[0]}" graphify-out/cross-repo-graph.json ;;   # merge-graphs needs at least two
  *) graphify merge-graphs "${graphs[@]}" --out graphify-out/cross-repo-graph.json ;;
esac
```

Name every repo the warning left out in your summary, with the reason the CLI printed.

Graphify clones into `~/.graphify/repos/<owner>/<repo>` and reuses existing clones on repeat runs. Each node in a graph `merge-graphs` built carries a `repo` attribute so you can filter by origin; when only one repo produced a graph, it is copied as is and has no `repo` attribute.

`graphify extract` needs an LLM key only for docs, papers and images. Without one it stops with `no LLM API key found`: add `--code-only` to index just the code, or `--backend gemini|kimi|claude|openai|deepseek|ollama|claude-cli` for the key or local model you have (`claude-cli` needs only the `claude` binary).

**Multiple local subfolders (monorepo or multi-service layout):**

For the same reason, build each subfolder with the CLI, which writes `graphify-out/` inside it, then merge at the project root:

```bash
mapfile -t GRAPHIFY_DIRS <<'GRAPHIFY_EOF_NONCE'
<one subfolder per line, e.g. ./core/>
GRAPHIFY_EOF_NONCE
graphs=()
for dir in "${GRAPHIFY_DIRS[@]}"; do
  if graphify extract "$dir"; then         # writes the subfolder's own graphify-out/graph.json
    graphs+=("$dir/graphify-out/graph.json")
  else
    echo "warning: no graph for $dir; left out of the merge" >&2
  fi
done
mkdir -p graphify-out
case ${#graphs[@]} in
  0) echo "error: no subfolder produced a graph" >&2; exit 1 ;;
  1) cp "${graphs[0]}" graphify-out/graph.json ;;   # merge-graphs needs at least two
  *) graphify merge-graphs "${graphs[@]}" --out graphify-out/graph.json ;;
esac
```

As above, name every subfolder the warning left out.

Once `graphify-out/graph.json` exists, the fast path above takes over: any codebase question runs `graphify query` directly on the merged graph — no re-extraction, no size gate.
