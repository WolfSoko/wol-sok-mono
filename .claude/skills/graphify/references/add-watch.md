# graphify reference: add a URL and watch a folder

Load this when the user ran `/graphify add <url>` or passed `--watch`. Neither is part of the default build.

## For /graphify add

Fetch a URL and add it to the corpus, then update the graph.

```bash
$(cat graphify-out/.graphify_python) -c "
import os, sys
from graphify.ingest import ingest
from pathlib import Path

try:
    out = ingest(os.environ['GRAPHIFY_URL'], Path('./raw'), author=os.environ.get('GRAPHIFY_AUTHOR') or None, contributor=os.environ.get('GRAPHIFY_CONTRIBUTOR') or None)
    print(f'Saved to {out}')
except ValueError as e:
    print(f'error: {e}', file=sys.stderr)
    sys.exit(1)
except RuntimeError as e:
    print(f'error: {e}', file=sys.stderr)
    sys.exit(1)
"
```

Set `GRAPHIFY_URL` to the actual URL, `GRAPHIFY_AUTHOR` to the user's name if provided, `GRAPHIFY_CONTRIBUTOR` likewise (see "Safe substitution" in `SKILL.md`; leave the optional ones unset). If the command exits with an error, tell the user what went wrong - do not silently continue. After a successful save, merge the new file with the `--update` pipeline, which rescans the scan root stored in `graphify-out/.graphify_root`. Do this only when `./raw` lies inside that root. Never run `--update` on `./raw` by itself: that rewrites `.graphify_root` to `./raw`, and the update then treats every file outside it as deleted and prunes it from the graph. If `./raw` lies outside the stored root, tell the user and offer a full rebuild over a folder that holds both.

Supported URL types (auto-detected):
- YouTube / any video URL → audio downloaded via yt-dlp, transcribed to `.txt` on next run (requires `pip install 'graphifyy[video]'`)
- Twitter/X → fetched via oEmbed, saved as `.md` with tweet text and author
- arXiv → abstract + metadata saved as `.md`
- PDF → downloaded as `.pdf`
- Images (.png/.jpg/.webp) → downloaded, Claude vision extracts on next run
- Any webpage → converted to markdown via html2text

---

## For --watch

Start a background watcher that monitors a folder and auto-updates the graph when files change.

```bash
$(cat graphify-out/.graphify_python) -m graphify.watch "$(cat graphify-out/.graphify_root)" --debounce 3
```

This watches the same folder graphify extracted, read from the trusted `graphify-out/.graphify_root` that Step 1 resolved - there is no path to substitute, so a scan root containing shell metacharacters can never be re-interpreted here. Behavior depends on what changed:

- **Code files only (.py, .ts, .go, etc.):** re-runs AST extraction + rebuild + cluster immediately, no LLM needed. `graph.json` and `GRAPH_REPORT.md` are updated automatically.
- **Docs, papers, or images:** writes a `graphify-out/needs_update` flag and prints a notification to run `/graphify --update` (LLM semantic re-extraction required).

Debounce (default 3s): waits until file activity stops before triggering, so a wave of parallel agent writes doesn't trigger a rebuild per file.

Press Ctrl+C to stop.

For agentic workflows: run `--watch` in a background terminal. Code changes from agent waves are picked up automatically between waves. If agents are also writing docs or notes, you'll need a manual `/graphify --update` after those waves.
