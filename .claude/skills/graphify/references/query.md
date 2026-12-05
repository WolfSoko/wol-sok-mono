# graphify reference: query, path, explain

Load this when the user asks a question against an existing graph, or runs `/graphify path` or `/graphify explain`. The core's query stub points here for the full traversal flow. These flows use the `graphify query` CLI when it is available and fall back to an inline NetworkX traversal otherwise.

Two traversal modes - choose based on the question:

| Mode | Flag | Best for |
|------|------|----------|
| BFS (default) | _(none)_ | "What is X connected to?" - broad context, nearest neighbors first |
| DFS | `--dfs` | "How does X reach Y?" - trace a specific chain or dependency path |

First check the graph exists:
```bash
$(cat graphify-out/.graphify_python) -c "
from pathlib import Path
if not Path('graphify-out/graph.json').exists():
    print('ERROR: No graph found. Run /graphify on the corpus first to build the graph.')
    raise SystemExit(1)
"
```
If it fails, stop and tell the user to run `/graphify <path>` first.

### Step 0 — Constrained query expansion (REQUIRED before traversal)

graphify's `query` CLI matches nodes via case-folded substring + IDF — there is **no stemming, no synonyms, no cross-language match** inside the binary, and the inline fallback below matches the same way. If the user's question uses different language or different domain vocabulary than the graph's labels (user says "обработчик" / graph says "handler"; user says "authentication" / graph says "Guardian"), the literal matcher returns 0 hits and the answer collapses to noise.

Fix this **without inventing tokens** by expanding the query against the actual graph vocabulary first:

1. Extract the token vocabulary from node labels:
```bash
$(cat graphify-out/.graphify_python) -c "
import json, re
from pathlib import Path
data = json.loads(Path('graphify-out/graph.json').read_text(encoding='utf-8'))
vocab = set()
for n in data['nodes']:
    for c in re.findall(r'[^\W\d_]+', n.get('label','') or '', re.UNICODE):
        parts = re.findall(r'[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+', c) or [c]
        for p in parts:
            t = p.lower()
            if 2 <= len(t) <= 30:  # 2 keeps short labels such as db, ui, io
                vocab.add(t)
Path('graphify-out/.vocab.txt').write_text('\n'.join(sorted(vocab)), encoding='utf-8')
print(f'vocab: {len(vocab)} tokens')
"
```

2. Read `graphify-out/.vocab.txt`. Then for the user's question, select **up to 12 tokens from this exact list** that semantically match the query intent. Hard constraints:
   - You MUST pick only tokens present in the vocabulary file. Do NOT invent tokens.
   - If a query concept has no plausible token in the vocab, skip it — do not substitute a near-synonym from training memory.
   - If **no** vocab tokens match the query at all, output an empty list and tell the user the corpus has no relevant vocabulary for this question. Do not fabricate a search.
   - Translate cross-language: Russian "аутентификация" → look for `auth`, `credential`, `token`, `security` IFF present in vocab.
   - Morphology: "handlers" maps to `handler` IFF present; "todos" maps to `todo` IFF present.

3. Print the selection explicitly to the user before running the query, so the expansion is auditable:
```
Query expanded to (from graph vocab, N tokens): [token1, token2, ...]
```
If the list is empty, say so plainly and stop — do not proceed to traversal.

### Step 1 — Traversal

Build the **expanded query string** by joining the selected tokens with spaces. Put this string into `GRAPHIFY_QUERY` (see "Safe substitution" in `SKILL.md`) — NOT the original user question, which goes into `GRAPHIFY_QUESTION` only for `save-result` at the end.

Prefer the CLI when it is installed:
```bash
graphify query "$GRAPHIFY_QUERY"
# or: graphify query "$GRAPHIFY_QUERY" --dfs --budget "$GRAPHIFY_BUDGET"
```

If the CLI is unavailable, load `graphify-out/graph.json` and run the traversal inline:

1. Find the 1-3 nodes whose label best matches the expanded tokens: an exact label first, then a label that starts with a token, then one that merely contains tokens. A one- or two-letter token counts only where a word or camelCase part of the label starts, so `db` finds `DbClient` and `listDBs` but not `feedback`.
2. Run the appropriate traversal from each starting node.
3. Read the subgraph - node labels, edge relations, confidence tags, source locations.
4. Answer using **only** what the graph contains. Quote `source_location` when citing a specific fact.
5. If the graph lacks enough information, say so - do not hallucinate edges.

Set `GRAPHIFY_MODE` to `bfs` or `dfs` and `GRAPHIFY_BUDGET` to the token budget (default `2000`, or whatever `--budget N` specifies) in the same Bash call. The `case` line rejects a budget that is not a positive integer before anything runs:

```bash
case "$GRAPHIFY_BUDGET" in ''|*[!0-9]*|0*) echo "error: --budget must be a positive integer" >&2; exit 1 ;; esac
$(cat graphify-out/.graphify_python) -c "
import os, sys, json
from graphify.paths import load_node_link_graph
from pathlib import Path

data = json.loads(Path('graphify-out/graph.json').read_text(encoding='utf-8'))
G = load_node_link_graph(data)

question = os.environ['GRAPHIFY_QUERY']
mode = os.environ['GRAPHIFY_MODE']
if mode not in ('bfs', 'dfs'):
    sys.exit(f'error: GRAPHIFY_MODE must be bfs or dfs, not {mode!r}')
token_budget = int(os.environ['GRAPHIFY_BUDGET'])
terms = [t.lower() for t in question.split() if len(t) >= 2]  # match the vocab threshold; keeps db/ui/api (#1392)

def term_hit(term, label):
    # A one- or two-letter term such as db must start a word or camelCase part, or it hits every label containing it (feedback).
    low = label.lower()
    if len(term) > 2 or len(low) != len(label):
        return term in low
    def starts_part(i):
        # A capital starts a part only at a case change (listDBs, HTTPServer), not inside BUILD_DIR.
        if i == 0 or not label[i - 1].isalpha():
            return True
        return label[i].isupper() and (not label[i - 1].isupper() or (i + 1 < len(label) and label[i + 1].islower()))
    return any(low.startswith(term, i) and starts_part(i) for i in range(len(label)))

def label_of(nid):
    return str(G.nodes[nid].get('label', nid))

def arc(u, v, edge):
    # graph.json is stored undirected; _src/_tgt keep each edge's real direction.
    s, t = edge.get('_src', u), edge.get('_tgt', v)
    return (s, t) if {s, t} == {u, v} else (u, v)

def match_key(nid):
    # Exact label beats prefix beats substring, so a partial match never hides the node named.
    raw = label_of(nid)
    label = raw.lower()
    hits = sum(1 for t in terms if term_hit(t, raw))
    exact = label == question.lower() or label in terms
    prefix = any(label.startswith(t) for t in terms)
    return (hits > 0, exact, prefix, hits, -len(label))

scored = sorted((match_key(nid), nid) for nid in G.nodes() if match_key(nid)[0])
start_nodes = [nid for _, nid in reversed(scored[-3:])]

if not start_nodes:
    print('No matching nodes found for query terms:', terms)
    sys.exit(0)

subgraph_nodes = set()

if mode == 'dfs':
    # DFS: follow one path as deep as possible before backtracking.
    # Depth-limited to 6 to avoid traversing the whole graph.
    visited = set()
    stack = [(n, 0) for n in reversed(start_nodes)]
    while stack:
        node, depth = stack.pop()
        if node in visited or depth > 6:
            continue
        visited.add(node)
        subgraph_nodes.add(node)
        for neighbor in G.neighbors(node):
            if neighbor not in visited:
                stack.append((neighbor, depth + 1))
else:
    # BFS: explore all neighbors layer by layer up to depth 3.
    frontier = set(start_nodes)
    subgraph_nodes = set(start_nodes)
    for _ in range(3):
        next_frontier = set()
        for n in frontier:
            neighbors = set(G.neighbors(n))
            if G.is_directed():
                # A DiGraph's neighbors() yields successors only; BFS must reach callers too.
                neighbors |= set(G.predecessors(n))
            next_frontier |= neighbors - subgraph_nodes
        subgraph_nodes.update(next_frontier)
        frontier = next_frontier

# Traversal chooses the nodes; collect relationships separately so seed edges,
# cycles, and cross-links are not lost just because both endpoints were visited.
# Taking the induced subgraph also keeps edges to nodes beyond the depth limit
# out of the result. data=True retains each edge's own attributes, including
# distinct parallel relationships in a MultiGraph.
subgraph_edges = [
    (u, v, edge_data)
    for u, v, edge_data in G.subgraph(subgraph_nodes).edges(data=True)
    if u != v
]
edges_at = {}
for i, (u, v, _) in enumerate(subgraph_edges):
    edges_at.setdefault(u, []).append(i)
    edges_at.setdefault(v, []).append(i)

# Token-budget aware output (~4 chars/token): each node is listed together with its
# not yet listed edges, best match first, so the budget never cuts all edges at once.
char_budget = token_budget * 4
ranked_nodes = sorted(subgraph_nodes, key=match_key, reverse=True)
output = f'Traversal: {mode.upper()} | Start: {[label_of(n) for n in start_nodes]} | {len(subgraph_nodes)} nodes, {len(subgraph_edges)} edges'
listed_edges = set()
shown_nodes = 0
for nid in ranked_nodes:
    d = G.nodes[nid]
    block = [f'  NODE {label_of(nid)} [src={d.get(\"source_file\",\"\")} loc={d.get(\"source_location\",\"\")}]']
    new_edges = [i for i in edges_at.get(nid, []) if i not in listed_edges]
    for i in new_edges:
        u, v, edge_data = subgraph_edges[i]
        u, v = arc(u, v, edge_data)
        block.append(f'  EDGE {label_of(u)} --{edge_data.get(\"relation\",\"\")} [{edge_data.get(\"confidence\",\"\")}]--> {label_of(v)}')
    text = '\n'.join(block)
    if shown_nodes and len(output) + 1 + len(text) > char_budget:
        break
    output += '\n' + text
    listed_edges.update(new_edges)
    shown_nodes += 1
if shown_nodes < len(ranked_nodes):
    output += f'\n... (budget ~{token_budget} tokens reached: {len(ranked_nodes) - shown_nodes} nodes and {len(subgraph_edges) - len(listed_edges)} edges left out - use --budget N for more)'
print(output)
"
```

Set `GRAPHIFY_QUERY` to the **expanded** query string. Then answer based on the subgraph output above, using only what the graph contains.

**Bypass check (hub/bridge questions only, #4426).** If the question is about why a node bridges communities or has unusually many edges (a hub/god node), the neighbour listing above only shows code that already has an edge to it — it cannot show code that does the hub's job without ever calling it. Before finalizing the answer: pick one or two literal, distinctive things the hub does (a hard-coded constant it wraps, a specific string it returns, the exact computation in its body), then grep the corpus for that literal text in files that have **no edge** to the hub node in the subgraph above. Report any hits separately, labeled "Bypasses", distinct from the normal neighbour list — each is a file that reimplements the hub instead of using it. Also check whether the hub's own community label names a different node: a shared utility is often clustered into its heaviest consumer's community, so the label can read as if that consumer were the bridge. If so, say so plainly in the answer rather than letting the label stand unquestioned.

After writing the answer, save it back into the graph so it improves future queries. Include the expanded tokens inside the `--answer` text (e.g. `"Expanded from original query via vocab: [tokens]. Then traversed..."`) so the next `--update` extracts the expansion history as a graph node:

```bash
$(cat graphify-out/.graphify_python) -m graphify save-result --question "$GRAPHIFY_QUESTION" --answer "$GRAPHIFY_ANSWER" --type query --nodes "${GRAPHIFY_NODES[@]}"
```

Set `GRAPHIFY_QUESTION` to the user's verbatim question, `GRAPHIFY_ANSWER` to your full answer text (containing the expanded-token trace), and `GRAPHIFY_NODES` (via `mapfile`) to the node labels you cited — all in the same Bash call as the command. This closes the feedback loop: the next `--update` will extract this Q&A as a node in the graph.

**Work memory (self-improving loop).** Add an `--outcome` so future sessions learn from this one — append `--outcome useful|dead_end|corrected` to the `save-result` command, and when correcting also `--correction "$GRAPHIFY_CORRECTION"` with the right answer in `GRAPHIFY_CORRECTION`, set like the others:

- `useful` — the cited nodes answered the question well (they become *preferred sources*).
- `dead_end` — the question/path led nowhere; don't re-derive it next time.
- `corrected` — the saved answer was wrong; `--correction` records what was right.

At the **start** of graph work, refresh and read the lessons: run `graphify reflect --if-stale` (cheap, deterministic, no LLM; `--if-stale` makes it a no-op when `LESSONS.md` is already newer than every input, e.g. when the git hook just refreshed it), then read `graphify-out/reflections/LESSONS.md`. It lists **preferred sources** (start there), **known dead ends** (skip them), and prior **corrections**. Running `reflect` yourself keeps the lessons current even without the git hook installed; if the post-commit hook *is* installed, `--if-stale` means your session-start run costs almost nothing.

---

## For /graphify path

Find the shortest path between two named concepts in the graph. Prefer the CLI when installed:

```bash
graphify path "$GRAPHIFY_NODE_A" "$GRAPHIFY_NODE_B"
```

If the CLI is unavailable, run it inline:

```bash
$(cat graphify-out/.graphify_python) -c "
import os, json, sys
import networkx as nx
from graphify.paths import load_node_link_graph
from pathlib import Path

data = json.loads(Path('graphify-out/graph.json').read_text(encoding='utf-8'))
G = load_node_link_graph(data)

a_term = os.environ['GRAPHIFY_NODE_A']
b_term = os.environ['GRAPHIFY_NODE_B']

def term_hit(term, label):
    # A one- or two-letter term such as db must start a word or camelCase part, or it hits every label containing it (feedback).
    low = label.lower()
    if len(term) > 2 or len(low) != len(label):
        return term in low
    def starts_part(i):
        # A capital starts a part only at a case change (listDBs, HTTPServer), not inside BUILD_DIR.
        if i == 0 or not label[i - 1].isalpha():
            return True
        return label[i].isupper() and (not label[i - 1].isupper() or (i + 1 < len(label) and label[i + 1].islower()))
    return any(low.startswith(term, i) and starts_part(i) for i in range(len(label)))

def find_node(term):
    # Exact label beats prefix beats substring, so a partial match never hides the node named.
    term = term.strip().lower()
    words = term.split()
    best, best_key = None, None
    for n in G.nodes():
        raw = str(G.nodes[n].get('label', n))
        label = raw.lower()
        hits = sum(1 for w in words if term_hit(w, raw))
        key = (label == term, label.startswith(term), hits, -len(label))
        if hits and (best_key is None or key > best_key):
            best, best_key = n, key
    return best

def edge_data(u, v):
    raw = G.get_edge_data(u, v)
    if raw is None:
        return None
    return next(iter(raw.values()), {}) if G.is_multigraph() else raw

def where(n):
    d = G.nodes[n]
    return ':'.join(str(x) for x in (d.get('source_file'), d.get('source_location')) if x)

def arc(u, v, edge):
    # graph.json is stored undirected; _src/_tgt keep each edge's real direction.
    s, t = edge.get('_src', u), edge.get('_tgt', v)
    return (s, t) if {s, t} == {u, v} else (u, v)

src = find_node(a_term)
tgt = find_node(b_term)

if src is None or tgt is None:
    print(f'Could not find nodes matching: {a_term!r} or {b_term!r}')
    sys.exit(0)

# A caller and its callee are connected whichever way the edge points, so search
# without direction and print each hop's real direction.
H = G.to_undirected(as_view=True) if G.is_directed() else G
try:
    path = nx.shortest_path(H, src, tgt)
    print(f'Shortest path ({len(path)-1} hops):')
    for i, nid in enumerate(path):
        label = G.nodes[nid].get('label', nid)
        print(f'  {label} ({where(nid)})')
        if i < len(path) - 1:
            nxt = path[i+1]
            forward = edge_data(nid, nxt)
            edge = forward if forward is not None else edge_data(nxt, nid)
            head, _ = arc(nid, nxt, edge) if forward is not None else arc(nxt, nid, edge)
            rel = edge.get('relation', '')
            conf = edge.get('confidence', '')
            print(f'    --{rel}--> [{conf}]' if head == nid else f'    <--{rel}-- [{conf}]')
except nx.NetworkXNoPath:
    print(f'No path found between {a_term!r} and {b_term!r}')
except nx.NodeNotFound as e:
    print(f'Node not found: {e}')
"
```

Set `GRAPHIFY_NODE_A` and `GRAPHIFY_NODE_B` to the actual concept names from the user. Then explain the path in plain language - what each hop means, why it's significant, citing the source locations.

After writing the explanation, save it back:

```bash
$(cat graphify-out/.graphify_python) -m graphify save-result --question "Path from $GRAPHIFY_NODE_A to $GRAPHIFY_NODE_B" --answer "$GRAPHIFY_ANSWER" --type path_query --nodes "$GRAPHIFY_NODE_A" "$GRAPHIFY_NODE_B"
```

---

## For /graphify explain

Give a plain-language explanation of a single node - everything connected to it. Prefer the CLI when installed:

```bash
graphify explain "$GRAPHIFY_NODE_NAME"
```

If the CLI is unavailable, run it inline:

```bash
$(cat graphify-out/.graphify_python) -c "
import os, json, sys
from graphify.paths import load_node_link_graph
from pathlib import Path

data = json.loads(Path('graphify-out/graph.json').read_text(encoding='utf-8'))
G = load_node_link_graph(data)

term = os.environ['GRAPHIFY_NODE_NAME']
term_lower = term.strip().lower()

def term_hit(term, label):
    # A one- or two-letter term such as db must start a word or camelCase part, or it hits every label containing it (feedback).
    low = label.lower()
    if len(term) > 2 or len(low) != len(label):
        return term in low
    def starts_part(i):
        # A capital starts a part only at a case change (listDBs, HTTPServer), not inside BUILD_DIR.
        if i == 0 or not label[i - 1].isalpha():
            return True
        return label[i].isupper() and (not label[i - 1].isupper() or (i + 1 < len(label) and label[i + 1].islower()))
    return any(low.startswith(term, i) and starts_part(i) for i in range(len(label)))

def where(n):
    d = G.nodes[n]
    return ':'.join(str(x) for x in (d.get('source_file'), d.get('source_location')) if x)

def arc(u, v, edge):
    # graph.json is stored undirected; _src/_tgt keep each edge's real direction.
    s, t = edge.get('_src', u), edge.get('_tgt', v)
    return (s, t) if {s, t} == {u, v} else (u, v)

# Find best matching node: exact label beats prefix beats substring.
words = term_lower.split()
nid, best_key = None, None
for n in G.nodes():
    raw = str(G.nodes[n].get('label', n))
    label = raw.lower()
    hits = sum(1 for w in words if term_hit(w, raw))
    key = (label == term_lower, label.startswith(term_lower), hits, -len(label))
    if hits and (best_key is None or key > best_key):
        nid, best_key = n, key
if nid is None:
    print(f'No node matching {term!r}')
    sys.exit(0)

data_n = G.nodes[nid]
print(f'NODE: {data_n.get(\"label\", nid)}')
print(f'  source: {where(nid) or \"unknown\"}')
print(f'  type: {data_n.get(\"file_type\",\"unknown\")}')
print(f'  degree: {G.degree(nid)}')
print()
print('CONNECTIONS:')
incident = list(G.edges(nid, data=True))
if G.is_directed():
    # Callers and importers point at this node, so they are only in its in-edges.
    incident += list(G.in_edges(nid, data=True))
for u, v, edge in incident:
    neighbor = v if u == nid else u
    rel = edge.get('relation', '')
    arrow = f'--{rel}-->' if arc(u, v, edge)[0] == nid else f'<--{rel}--'
    nlabel = G.nodes[neighbor].get('label', neighbor)
    print(f'  {arrow} {nlabel} [{edge.get(\"confidence\", \"\")}] ({where(neighbor)})')
"
```

Set `GRAPHIFY_NODE_NAME` to the concept the user asked about. Then write a 3-5 sentence explanation of what this node is, what it connects to, and why those connections are significant. Use the source locations as citations.

After writing the explanation, save it back:

```bash
$(cat graphify-out/.graphify_python) -m graphify save-result --question "Explain $GRAPHIFY_NODE_NAME" --answer "$GRAPHIFY_ANSWER" --type explain --nodes "$GRAPHIFY_NODE_NAME"
```
