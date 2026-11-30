# Spec: CLAUDE.md: remove the duplicated Nx configuration block ([#3319](https://github.com/WolfSoko/wol-sok-mono/issues/3319))

## Goal

The root `CLAUDE.md` holds exactly one Nx agent-config block ("General Guidelines for working with Nx", "Scaffolding & Generators", "When to use nx_docs"), between `<!-- nx configuration start-->` and `<!-- nx configuration end-->`, so an `nx` agent-config update refreshes the only copy there is.

## Today

The file ends with two copies of the block, identical line by line (`diff` of both sections is empty):

- lines 290-309: the first copy, with an end marker but no start marker;
- lines 311-333: the second copy, with the start marker, the "Leave the start & end comments" note and the end marker.

## Decisions

- **Keep the second copy, remove the first.** The second is already complete with both markers and the note that `nx` looks for; removing the first copy and its stray end marker leaves the file as `nx` would write it. Re-adding a start marker to the first copy instead would change more lines for the same result.
- **`AGENTS.md` stays as it is.** It holds one complete block already (lines 45-67) and is outside the issue's scope.

## Non-goals

- Changing the content of the Nx block.
- Any other edit to `CLAUDE.md` or another agent file.

## Acceptance

1. `CLAUDE.md` holds exactly one `<!-- nx configuration start-->` and one `<!-- nx configuration end-->`, start before end, and each of the three Nx headings exactly once, between them.
2. The diff of `CLAUDE.md` removes only the first copy (its headings, lines, end marker and the blank lines around it) and adds nothing.
3. `npx nx format:check` passes for `CLAUDE.md`.

## Open questions

None.
