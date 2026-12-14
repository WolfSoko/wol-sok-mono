# Plan #3421, step 1: place deleted files in the project graph at the base

Spec: [docs/specs/3421-release-a-moved-project-redeploys-every-app-and-patch-releases-every-npm-package-without-a-change.md](../specs/3421-release-a-moved-project-redeploys-every-app-and-patch-releases-every-npm-package-without-a-change.md)

Step 1 of 2 (spec D1, acceptance 1, 2 and 4). One PR, "Part of #3421", branch `3421-release-moved-projects` off `main`. Step 2 (spec D2) gets its own plan and PR once this one is deployed.

Before each commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`, and `npx nx test tools` (the selection's tests live there).

## 1. Unit tests first: moves and removals (red)

- File: `tools/ci/release-affected.test.mjs`.
- `selectReleaseAffected` takes `baseProjects` (the graph at the base) in place of `projects`. The fixtures' `PROJECTS` become the base graph; the existing deletion tests keep their expectations under the new name.
- New cases:
  - A move: `libs/shared/legal` deleted file by file (its `project.json` included) and re-added under `libs/infra/legal`; `shared-legal` is a candidate under its new root, its dependents read the new files. Kept: `shared-legal` ("was deleted from it") and its dependents at the base; dropped: the rest; no reason starts with "Nx's verdict".
  - A removal: `libs/shared/legal` deleted, no project under that name at the head. Kept: exactly the candidates that depended on it at the base, directly or not.
  - A removed nested project (`tools/federation/project.json` and its files deleted): the deletion belongs to `tools-federation`, so only its dependents at the base are kept, not the readers of `tools/`.
  - The rewritten "deleted `project.json`" case: it now counts for its own project, no longer Nx's verdict.
  - Still Nx's verdict: a file deleted outside every base project, and an unreadable base graph (`baseProjects: undefined`).
- Run `node --test tools/ci/release-affected.test.mjs`: the new cases fail.

## 2. Place deletions by the base graph (green)

- File: `tools/ci/release-affected.mjs`.
- `selectReleaseAffected({ …, baseProjects })`: `placeDeletions` looks the owner up in `baseProjects`, `reachOf(baseProjects)`. `removesProject` goes.
- `readProjects(ref)`: a temporary `git worktree add --detach` of the ref (`GIT_LFS_SKIP_SMUDGE=1`), the checkout's `node_modules` linked in, `nx graph --file` with `NX_DAEMON=false` run there (`runNx` gains a `cwd`), then `git worktree remove --force`, with `rm` and `git worktree prune` where that fails. Failing returns `undefined`, as today.
- `main()`: reads `readProjects(options.base ?? 'HEAD')` only when the range deletes a file.
- The header comment and the JSDoc say "at the base".
- Check: the unit tests pass, and so does the whole file.
- Commit: `fix(tools): place deleted files in the project graph at the base for the release selection`.

## 3. Workspace test: the base graph of a real ref

- File: `tools/ci/release-affected.test.mjs`, "release-affected on the workspace".
- The existing case "deploys only the app a file was deleted from" (`--files`) now goes through the worktree at `HEAD`. Add one case that runs the script on a synthetic commit on top of HEAD (`commit-tree`, as `commitAddingToGitignore` does) that deletes a whole non-published lib's folder and adds nothing else. Expected: `--target=build --projects=tag:published` selects nothing, and `--target=deploy` selects only that lib's deploying dependents. A move needs the same lib's files at a new root plus a `tsconfig.base.json` retarget; the PR #3420 dry run (task 4) covers it on real history.
- Commit together with task 2 if it fits, or as `test(tools): …`.

## 4. Dry run on PR #3420's range (acceptance 1)

- `git worktree add` of `87c3433` with the new script copied in, run `--base=87c3433~1 --head=87c3433` for `--target=deploy` and for `--target=build --projects=tag:published`, stderr kept.
- Expected: no "Nx's verdict" line, no published package selected, and only the two CDK stacks importing the moved lib (`bacteria-game-remote-cdk`, `pacetrainer-cdk`) among the deploys, both through their own changed `main.ts` or the moved lib.
- The output goes into the PR description, not into a commit.

## 5. Docs

- `CLAUDE.md`, Testing, "What a release deploys": deleted files are placed in the graph at the base (a moved or removed project counts for itself and its dependents at the base); a deleted `project.json` no longer keeps Nx's verdict.
- Commit: `docs(tools): …` or with task 2.

## 6. PR, review, test

- PR to `main`, "Part of #3421", with spec, plan and code.
- Review by a fresh subagent with the code-review skill against the spec; fixes; review posted as a PR comment; `@coderabbitai review` requested.
- Each acceptance point (1, 2, 4) with its result in the PR description.

## Risks

- The version job's and deploy legs' checkouts are partial (blobless, treeless): the worktree fetches the base's missing trees and blobs on demand. The base is the last release or deploy tag, close to the head, so few objects are missing. A failure only falls back to Nx's verdict, today's behaviour.
- `nx graph` in the worktree uses the head's `node_modules`. A base with other plugin versions could fail to build its graph; it then falls back to Nx's verdict too.
