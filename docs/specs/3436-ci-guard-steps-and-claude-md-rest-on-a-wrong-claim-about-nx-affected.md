# CI guard steps and CLAUDE.md rest on a wrong claim about nx affected

Issue: [#3436](https://github.com/WolfSoko/wol-sok-mono/issues/3436). Related: [#3107](https://github.com/WolfSoko/wol-sok-mono/issues/3107).

## Goal

Five guards run as uncached `ci-cd.yml` steps because "a change makes only its own project affected, never `tools`". On Nx 23.3 in its default (legacy) affected mode that is wrong: a `{workspaceRoot}/…` target input makes its project affected when a file it matches changes. Correct the reason everywhere it is stated, keep the steps the measurement still needs (with their true reason), and drop the steps `tools:test`'s inputs already cover.

## Measurement

`NX_DAEMON=false npx nx show projects --affected --base=HEAD~1 --head=HEAD` on a throwaway commit off `main` (31ccd61), one change per commit:

| Change                                                                                     | Affected                                                                          | `tools`?                                 |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------- |
| `apps/fourier-analysis-remote/project.json`: dev `outputPath` set to the production folder | fourier-analysis-remote, federation-shared-singletons, …, **tools**, tools-deploy | yes, through `{workspaceRoot}/**/*.json` |
| edit `.claude/skills/graphify/SKILL.md`                                                    | wolsok, **tools**                                                                 | yes, `.claude/skills/graphify/**/*`      |
| new `.claude/skills/graphify/new-file.txt`                                                 | wolsok, **tools**                                                                 | yes                                      |
| delete `.claude/skills/graphify/.graphify_version`                                         | wolsok, **tools**                                                                 | yes                                      |
| edit `docs/graphify.md`, `.claude/settings.json`, `.oxfmtrc.json` (`--files`)              | wolsok, **tools**                                                                 | yes                                      |
| rename `apps/bacteria-game-remote/firestore.rules` (named by a deploy input)               | bacteria-game-remote, bacteria-wars-functions                                     | no                                       |
| new `apps/pacetrainer/stray.mjs`                                                           | pacetrainer                                                                       | no                                       |
| new root `stray-root.mjs`                                                                  | wolsok                                                                            | no                                       |
| new `.github/stray.mjs`                                                                    | wolsok                                                                            | no                                       |

## Decisions

1. **Remove "Federated apps keep their dev output apart" and "Graphify skill matches speed-dev".** Every file these two tests read is matched by an input of `tools:test` (`federation-dev-output.test.mjs`: every `project.json` and `ci-cd.yml`; `graphify-skill.test.mjs`: the skill folder, `docs/graphify.md`, `.claude/settings.json`, `.oxfmtrc.json`, `ci-cd.yml`), so `nx affected -t test` already runs them for any change that can break them.
2. **Keep the other three, with their true reason.** `tools:test` names no input matching an arbitrary renamed file (any type, anywhere) a target input names, a new script in an app or lib, or a new root script; naming those would mean every source file, so `tools:test` would run on every PR anyway. The step runs the single file in seconds.
3. **Replace the step assertion of the two removed guards with an input assertion.** Each test asserts that every file it reads matches an input of `tools:test` (Nx's own `matchGlobPaths` on the `{workspaceRoot}/…` patterns, `!` exclusions included), so a later narrowing of those inputs fails the test instead of silently dropping the guard. A shared helper `assertToolsTestReads(paths)` goes into `tools/ci/workspace-projects.mjs`, next to `assertRunsOnEveryCiRun`.
4. **Name the dependency on Nx's legacy affected mode** wherever a guard relies on inputs making `tools` affected (the two tests, the helper, CLAUDE.md, `docs/graphify.md`), as #3107 does.
5. **The typecheck-specs plugin's "names only `tools`" note** (CLAUDE.md Testing, `tools/nx/typecheck-specs.mjs`, `typecheck-specs.test.mjs`) is the same wrong claim: the plugin file is an input of every target it infers. Correct it too (found in review).
6. **Old specs stay as written.** `docs/specs/3051-…`, `3107-…`, `3133-…`, `3143-…` record what was believed then; they are history, not guidance.

## Non-goals

- Changing `tools:test`'s inputs.
- Moving the three remaining guards into Nx.
- Nx's non-legacy affected mode (#3107 tracks it).

## Acceptance

- No comment in `ci-cd.yml`, `tools/ci/*.mjs`, CLAUDE.md or `docs/graphify.md` claims a change "makes only its own project affected, never `tools`" or that a `{workspaceRoot}` input never makes its project affected.
- The three remaining uncached steps each name their actual reason (what no input of `tools:test` matches).
- The two removed steps are backed by the measurement above (in the PR).
- `federation-dev-output.test.mjs` and `graphify-skill.test.mjs` fail when `tools:test`'s inputs stop matching a file they read; `npx nx test tools` passes.

## Open questions

None.
