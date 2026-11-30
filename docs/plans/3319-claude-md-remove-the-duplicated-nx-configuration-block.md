# Plan: CLAUDE.md: remove the duplicated Nx configuration block ([#3319](https://github.com/WolfSoko/wol-sok-mono/issues/3319))

Spec: `docs/specs/3319-claude-md-remove-the-duplicated-nx-configuration-block.md`.

## 1. Remove the first copy

- `CLAUDE.md`: delete the first Nx block (from its `## General Guidelines for working with Nx` to its `<!-- nx configuration end-->` and the blank line after it), so the "Agent skills" section is followed directly by the marked block.
- Check: `grep -c` gives 1 for each marker and each Nx heading; the start marker comes before the end marker; `git diff --stat` shows only deletions in `CLAUDE.md`; `npx nx format:check --files=CLAUDE.md` passes.
- No test: the file is documentation read by agents, no code reads it.
- Commit (with spec and plan): `chore(nx): keep one Nx configuration block in CLAUDE.md`.
