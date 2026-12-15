# Plan #3421

Spec: [docs/specs/3421-release-a-moved-project-redeploys-every-app-and-patch-releases-every-npm-package-without-a-change.md](../specs/3421-release-a-moved-project-redeploys-every-app-and-patch-releases-every-npm-package-without-a-change.md)

Two steps, each its own PR "Part of #3421". Step 1 (selection) is merged as PR #3451; step 2 (bump) follows it.

## Step 1: place deleted files in the project graph at the base

Step 1 of 2 (spec D1, acceptance 1, 2 and 4). One PR, "Part of #3421", branch `3421-release-moved-projects` off `main`. Step 2 (spec D2) gets its own plan and PR once this one is deployed.

Before each commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`, and `npx nx test tools` (the selection's tests live there).

### 1. Unit tests first: moves and removals (red)

- File: `tools/ci/release-affected.test.mjs`.
- `selectReleaseAffected` takes `baseProjects` (the graph at the base) in place of `projects`. The fixtures' `PROJECTS` become the base graph; the existing deletion tests keep their expectations under the new name.
- New cases:
  - A move: `libs/shared/legal` deleted file by file (its `project.json` included) and re-added under `libs/infra/legal`; `shared-legal` is a candidate under its new root, its dependents read the new files. Kept: `shared-legal` ("was deleted from it") and its dependents at the base; dropped: the rest; no reason starts with "Nx's verdict".
  - A removal: `libs/shared/legal` deleted, no project under that name at the head. Kept: exactly the candidates that depended on it at the base, directly or not.
  - A removed nested project (`tools/federation/project.json` and its files deleted): the deletion belongs to `tools-federation`, so only its dependents at the base are kept, not the readers of `tools/`.
  - The rewritten "deleted `project.json`" case: it now counts for its own project, no longer Nx's verdict.
  - Still Nx's verdict: a file deleted outside every base project, and an unreadable base graph (`baseProjects: undefined`).
- Run `node --test tools/ci/release-affected.test.mjs`: the new cases fail.

### 2. Place deletions by the base graph (green)

- File: `tools/ci/release-affected.mjs`.
- `selectReleaseAffected({ …, baseProjects })`: `placeDeletions` looks the owner up in `baseProjects`, `reachOf(baseProjects)`. `removesProject` goes.
- `readProjects(ref)`: a temporary `git worktree add --detach` of the ref (`GIT_LFS_SKIP_SMUDGE=1`), the checkout's `node_modules` linked in, `nx graph --file` with `NX_DAEMON=false` run there (`runNx` gains a `cwd`), then `git worktree remove --force`, with `rm` and `git worktree prune` where that fails. Failing returns `undefined`, as today.
- `main()`: reads `readProjects(options.base ?? 'HEAD')` only when the range deletes a file.
- The header comment and the JSDoc say "at the base".
- Check: the unit tests pass, and so does the whole file.
- Commit: `fix(tools): place deleted files in the project graph at the base for the release selection`.

### 3. Workspace test: the base graph of a real ref

- File: `tools/ci/release-affected.test.mjs`, "release-affected on the workspace".
- The existing case "deploys only the app a file was deleted from" (`--files`) now goes through the worktree at `HEAD`. Add one case that runs the script on a synthetic commit on top of HEAD (`commit-tree`, as `commitAddingToGitignore` does) that deletes a whole non-published lib's folder and adds nothing else. Expected: `--target=build --projects=tag:published` selects nothing, and `--target=deploy` selects only that lib's deploying dependents. A move needs the same lib's files at a new root plus a `tsconfig.base.json` retarget; the PR #3420 dry run (task 4) covers it on real history.
- Commit together with task 2 if it fits, or as `test(tools): …`.

### 4. Dry run on PR #3420's range (acceptance 1)

- `git worktree add` of `87c3433` with the new script copied in, run `--base=87c3433~1 --head=87c3433` for `--target=deploy` and for `--target=build --projects=tag:published`, stderr kept.
- Expected: no "Nx's verdict" line, no published package selected, and only the two CDK stacks importing the moved lib (`bacteria-game-remote-cdk`, `pacetrainer-cdk`) among the deploys, both through their own changed `main.ts` or the moved lib.
- The output goes into the PR description, not into a commit.

### 5. Docs

- `CLAUDE.md`, Testing, "What a release deploys": deleted files are placed in the graph at the base (a moved or removed project counts for itself and its dependents at the base); a deleted `project.json` no longer keeps Nx's verdict.
- Commit: `docs(tools): …` or with task 2.

### 6. PR, review, test

- PR to `main`, "Part of #3421", with spec, plan and code.
- Review by a fresh subagent with the code-review skill against the spec; fixes; review posted as a PR comment; `@coderabbitai review` requested.
- Each acceptance point (1, 2, 4) with its result in the PR description.

### Risks

- The version job's and deploy legs' checkouts are partial (blobless, treeless): the worktree fetches the base's missing trees and blobs on demand. The base is the last release or deploy tag, close to the head, so few objects are missing. A failure only falls back to Nx's verdict, today's behaviour.
- `nx graph` in the worktree uses the head's `node_modules`. A base with other plugin versions could fail to build its graph; it then falls back to Nx's verdict too.

## Step 2: derive each package's bump from the release range

Step 2 of 2 (spec D2, acceptance 3, 4 and 5). One PR, "Part of #3421", branch `3421-release-bump-range` off `main`.

Before each commit: `npx nx format:write`, `npx nx affected -t lint,lint-templates`, and `npx nx test tools`; the slow workspace cases filtered with `node --test --test-name-pattern=<name> <file>` while iterating.

### How it works

The version step keeps today's selection and then asks a second script, per selected package, which commits of the release range bump it:

```
selected=$(node tools/ci/release-affected.mjs --base=v<version.json> --head=HEAD --target=build --projects='tag:published')
bumps=$(node tools/ci/release-bumps.mjs --base=v<version.json> --head=HEAD --projects=<selected>)   # "<project>:<level>" a line
node tools/release/version-packages.mjs <bumps>                                                       # skipped when empty
npx commit-and-tag-version
```

- **Level of a commit** (`commitLevel(message)`): Nx's own header pattern (`type(scope)!: description`); a breaking change (`!` or `BREAKING CHANGE:` in the body) is `major`, otherwise the type's level from Nx 23's default `conventionalCommits` types: `feat` minor, `fix` patch, every other type (`perf` included, which Nx 23 maps to `none`) nothing, as is a message that is no Conventional Commit. A unit test compares the table with Nx's `DEFAULT_CONVENTIONAL_COMMITS_CONFIG`, so an Nx upgrade that changes a level fails it.
- **Who reads a commit**: for each non-merge commit of `base..head` with a level, its own diff (`<commit>~1..<commit>`) goes through the selection's own judgement, `selectReleaseAffected`, with the selected packages as candidates, the inputs of each package's `build` closure read once at the head, and the graph at the commit's parent for its deletions (at the commit itself for files a `.gitignore` change newly ignores), with one difference: the root files of `keepsNxVerdict` (lockfile, root `package.json`, `nx.json`, a root `tsconfig*.json`, `tsconfig.base.json` beyond a paths-only change) are taken out of the commit's changed files first, so they never count by themselves. A merge commit carries no change of its own (its branch's commits are judged one by one) and no level.
- Where the judgement cannot tell (a package's inputs or the graph could not be read, a file deleted outside every project), the commit counts for the package: a needless patch costs less than a fix that never ships.
- **A package's bump** is the highest level among the commits it reads; a package without one is left out and printed with its reason on stderr (`no bump for ws-thanos: no feat/fix commit of the range changes a file its build reads`), as `release-affected.mjs` prints its verdicts.
- **Versioning in one call**: `tools/release/version-packages.mjs` writes the bumps as an Nx version plan (`.nx/version-plans/release-range.md`, frontmatter `<project>: <level>`, never committed) and runs Nx's `ReleaseClient` with `versionPlans: true` laid over `nx.json`'s release config (version plans then win as the bump's source; `conventionalCommits: false` would also drop the current version's resolution from the package's tag, so it stays on), `--projects` the bumped packages. Nx applies each package's own level, writes one `chore(release): publish` commit and one tag `<project>@<version>` per package, exactly as today; the plan file is removed afterwards (`deleteVersionPlans` stays off, so the commit holds only the manifests). Checked with a dry run on `main`: `ws-thanos: patch` and `spa-cdk-stack: minor` gave 18.4.44 and 1.7.0, the other two packages "no changes". `nx.json` stays untouched, so this PR releases no app through Nx's verdict.
- This replaces the spec's "one `nx release version <specifier>` call per level": each such call commits and tags, so a release with two levels would make two release commits. Spec D2 is updated to say so, and that Nx 23 maps `perf` to `none`.
- No changelog changes: the version step runs no `nx release changelog`; the release notes stay `commit-and-tag-version`'s `CHANGELOG.md`.

### 1. Commit levels (red, then green)

- Files: `tools/ci/release-bumps.mjs` (new), `tools/ci/release-bumps.test.mjs` (new).
- Tests: `commitLevel` for `feat(x):`, `fix:`, `perf(x):`, `chore(release):`, `refactor(x)!:`, a `BREAKING CHANGE:` body, `Merge pull request …`, a free-text message; the table against Nx's defaults; `packageBumps` takes the highest level per package and leaves packages without one out.
- Commit: `fix(tools): derive each npm package's version bump from the release range` (with task 2 if it stays small).

### 2. Per-commit judgement (red, then green)

- Files: `tools/ci/release-bumps.mjs`, its test; `tools/ci/release-affected.mjs` exports `changesOf` and `readInputs` (no behaviour change).
- `readersOf({ packages, changes, inputsOf, baseProjects, headProjects })`: `selectReleaseAffected` with `keepsNxVerdict` files taken out of `changedFiles`.
- Unit tests, on the fixtures style of `release-affected.test.mjs`:
  - a package's own source changed: read;
  - a lockfile-only change (`fix(deps)`): read by none (settled in request 2614);
  - the package's own `package.json` dependency change: read (settled in request 2614);
  - `nx.json` or a non-paths `tsconfig.base.json` change only: read by none (acceptance 5);
  - a paths-only `tsconfig.base.json` change counts as the files its aliases point to (through `changesOf`'s refinement, covered in task 3);
  - a deletion inside a project the package depends on at the parent: read; a deletion outside every project or unreadable inputs: read (fail-safe).
- CLI `main()`: `git rev-list --no-merges --reverse base..head`, each commit's message, level first (no diff read for a commit without one), then `changesOf` on `<commit>~1..<commit>` with `--target=build`, `readProjects` only where the commit deletes or newly ignores files; prints `<project>:<level>` and the reasons on stderr.

### 3. Workspace tests: real history (acceptance 3 and 5)

- File: `tools/ci/release-bumps.test.mjs`, "release-bumps on the workspace", synthetic commits on top of HEAD written with `commit-tree` (never checked out). The helpers `git`, `commitRemoving` and `commitAddingToGitignore` of `release-affected.test.mjs` move to a shared test module `tools/ci/test-commits.mjs` with a general `commitChanging(files, message, parent)`, used by both test files.
- Cases:
  - Acceptance 3: `A` = `fix(ws-thanos): …` on a `ws-thanos` source, `B` = `chore(ws-thanos): …` on the same file on top of it. `--base=A --head=B` bumps nothing; `--base=A~1 --head=B` gives `ws-thanos:patch`.
  - Acceptance 5: `feat(angular-examples): …` changing a non-paths option of `tsconfig.base.json`, and one changing `nx.json`, each alone in the range: nothing bumps for `--projects` of all four packages.
  - `fix(deps): …` changing only `package-lock.json`: nothing; `fix(deps): …` changing a dependency in `libs/public/ws-thanos/package.json`: `ws-thanos:patch`.
  - `feat(ws-loading-wave): …` on its source and a `fix(tools): …` on a tools script: `ws-loading-wave:minor` only.
- The inputs read at the checkout's head serve every synthetic commit, as they change none of the projects' configs.

### 4. Version step

- Files: `tools/release/version-packages.mjs` (new), its test `tools/release/version-packages.test.mjs`, `.github/workflows/release.yml`.
- `versionPlan(bumps)` renders the plan (unit test: frontmatter, a message line Nx requires, refuses an unknown level or an empty list). The CLI takes `<project>:<level>` arguments and `--dry-run`; it removes the plan in a `finally`.
- A workspace test runs `version-packages.mjs --dry-run ws-thanos:patch spa-cdk-stack:minor` and checks the two new versions in its output and that `.nx/version-plans/` is gone afterwards.
- `release.yml`'s version step: the selection as before, then `bumps=$(node tools/ci/release-bumps.mjs …)` (no pipe, as the selection: a failing script fails the step), `echo` of the bumps into the job summary, `node tools/release/version-packages.mjs $bumps` only when there are any, then `commit-and-tag-version` as before. The comment says why the range decides the level.
- The `release.yml` cases in `release-affected.test.mjs` check the new calls: the bumps come from the same range as the selection, no `nx release version` call is left in the step, the version call is skipped without bumps.

### 5. Docs

- `CLAUDE.md`, Testing, "What a release deploys": the version job's bump comes from the commits of the release range that change a file the package's `build` reads, root files alone never bump, the level follows Nx's default types, applied through a version plan in one Nx call.
- Spec D2: the two corrections above.

### 6. PR, review, test

- PR to `main`, "Part of #3421", with plan, spec update and code.
- Review by a fresh subagent with the code-review skill against the spec; fixes; review posted as a PR comment; `@coderabbitai review` requested.
- Acceptance 3, 4 and 5 with their results in the PR description, plus a dry run of the new version step on `main`'s current range.
- After the merge: the release of this PR's own range (`fix(tools)` only, no package build input) must version no package; the job log shows the bumps line.

### Risks

- Reading each bumping commit's diff and, for a deleting commit, a worktree graph costs time in the version job (about 6 s a graph). Release ranges hold a handful of commits; the job's 15-minute timeout stays far off.
- The version plan path goes through Nx's public `ReleaseClient`; a future Nx that changes version plans fails the workspace test of task 4 before a release does.
