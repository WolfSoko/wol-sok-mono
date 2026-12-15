# Spec #3421: a moved project redeploys every app and patch-releases every npm package without a change

Issue: [#3421](https://github.com/WolfSoko/wol-sok-mono/issues/3421)

## Goal

A release ships only what changed. A project move or removal, a normal refactoring, redeploys only the moved project's readers and releases no npm package whose build it did not touch. A published package gets a new version only for a `fix`/`feat` (or breaking) commit of the release range that changes what the package ships, never for an older commit before the range or for a commit that only touched a root file Nx relates to every project.

The issue has two independent causes, delivered as two PRs of this issue ("Part of #3421"):

1. **Selection** (`tools/ci/release-affected.mjs`): a moved or removed project falls back to Nx's verdict, which keeps every candidate.
2. **Bump** (`release.yml`'s version step): `nx release version` counts commits from before the release range, and counts every `fix`/`feat` touching a root file as an indirect patch of every selected package.

This spec settles both. The plan covers step 1. Step 2 gets its own plan in the session that delivers it.

## State on `main`

- `release-affected.mjs` diffs with `--no-renames`, so a move shows up as deletions at the old root and additions at the new one. `placeDeletions` looks up each deleted file's owner in the project graph **at the head** (`readProjects`, `nx graph` of the checkout). The old root has no project there, so the deletion gets no owner. A deleted `project.json` is never placed either (`removesProject`), since at the head its files fall to an enclosing project. `nxVerdictReason` then keeps Nx's verdict, every candidate, for the whole range.
- PR #3420 (87c3433) moved `libs/shared/firebase-domain-cdk` to `libs/infra/firebase-domain-cdk`. Its release (run 47840551943) deployed all 11 apps and published no-op patches of all 4 packages; the version job's log reads `kept <pkg>: Nx's verdict: libs/shared/firebase-domain-cdk/README.md was deleted`.
- The version step runs `nx release version --projects=<selected>` with `conventionalCommits` and `projectsRelationship: independent`. Nx resolves each package's bump from the commits since **that package's own tag**, and in `determineSemverChange` (`nx/dist/src/command-line/release/utils/semver.js`, Nx 23.3.3, `useCommitScope`) every commit that touches a file affecting the project, but has another scope, counts as an indirect **patch**, whatever its type, unless the type maps to `none`. Nothing in the config switches indirect bumps off for `fix`/`feat` alone.
- Two releases of the same kind followed: run 47840551943 (the move, with an older `fix` on `.oxlintrc.json` inside the packages' tag range), and run 49113839969 (a `chore(nx)` release, with `feat(angular-examples)` #3443 on `tsconfig.base.json` in the tag range: all 4 packages patched again).

## Non-goals

- Deleted files matched against task input globs: that stays #3087.
- `.nxignore` changes: that stays #3324.
- Which projects Nx calls affected (the candidates): the selection still only filters them.
- The npm leg (`bumped-packages.mjs`): it publishes what the version job bumped and stays as it is.
- The deploy legs' own base (the previous deploy tag): unchanged.

## Decisions

### D1 (step 1): place every deleted file in the project graph at the base

A deleted file lay in the project that owned it **at the base**; that project and the projects depending on it at the base are the ones that read it. So the selection reads the project graph at the base, not at the head, to place deletions:

- `readProjects(ref)` checks the ref out into a temporary `git worktree` (detached, `GIT_LFS_SKIP_SMUDGE=1`, the checkout's `node_modules` linked in), runs `nx graph --file=<tmp>` there with `NX_DAEMON=false`, and removes the worktree again. Measured locally: about 6 s for the graph, the same as at the head.
- With `--base/--head` the ref is the base. With `--files` (no range; the listed paths missing in the checkout count as deleted) it is `HEAD`, where those files still lie.
- It is read only when the range deletes a file, as today's head graph is.
- Each deletion's owner is the longest project root at the base holding it (`ownerRoot`, never the root project `.`); its name is the base's name. A candidate is kept for it when it **is** that project (a moved project keeps its name), when it **depends on it at the base**, directly or not, or when its inputs hold a file under that root (unchanged from #3054).
- A deleted `project.json` is placed like any other file: at the base it lies in its own project. The special case `removesProject` goes.
- What still keeps Nx's verdict for every candidate: a deletion outside every project at the base (owned by the root project only), and a base graph that could not be read (worktree or `nx graph` failed), as an unreadable head graph does today.

Why the base graph and not "a project that exists under another root at the head": a move and a removal are then one rule, the dependents are those that really read the deleted files (acceptance 2 asks for the base's), and it fixes the enclosing-root case (`tools/vite` removed, its files would fall to `tools` at the head) without a special case. The head graph is no longer needed for deletions at all.

Why a worktree: Nx builds its graph from the files on disk; there is no supported way to compute it for another commit. The version job's checkout is blobless and the deploy legs' treeless, so Git fetches the base's trees and blobs on demand; the CI/CD main job's is treeless too. The empty-tree base of a first deployment deletes nothing, so it never needs a graph.

### D2 (step 2): derive each package's bump from the release range, by the files the package's build reads

The version step stops letting Nx choose the bump. For each package the selection kept, it computes the bump from the commits of the release range (`v<version.json>..HEAD`), and hands it to Nx as an explicit bump per package: a version plan (`.nx/version-plans/`, never committed) that Nx's `ReleaseClient` applies with `versionPlans` laid over `nx.json`, in one call (switching `conventionalCommits` off would drop the current version's resolution from the package's tag), so the release keeps one `chore(release): publish` commit and one tag per package. A package without a bumping commit is left out.

A commit counts for a package only when it changes a file the package's `build` reads, judged as the selection judges the range: the file is in the inputs of the package's `build` task closure, or it is deleted inside a project the package is or depends on at the commit's parent. The root files that only keep Nx's verdict (`keepsNxVerdict`: the lockfile, root `package.json`, `nx.json`, a root `tsconfig*.json`) never count by themselves: Nx relates them to every project, and a package's published output does not change with them. A paths-only `tsconfig.base.json` change counts as the files its aliases point to, as in the selection. Its conventional type then gives the level, as Nx 23's default `conventionalCommits` types do: `feat` minor, `fix` patch, a breaking change (`!` or `BREAKING CHANGE:`) major, every other type nothing (`perf` included, which Nx 23 maps to `none`). The 0.x adjustment Nx applies stays Nx's, as the specifier goes through it unchanged.

Why this and not the issue's alternatives:

- Only passing the release range to Nx still bumps for an indirect `fix`/`feat` inside the range (the second case of the issue's comment).
- Dropping a package whose own sources did not change since its tag still bumps a package whose sources did change by a `chore` or `refactor`, from an unrelated older `fix`, and the tag range is the very range that lags.
- Configuring `conventionalCommits` cannot do it: in Nx 23.3.3 the only way to stop an indirect bump is a type mapped to `none`, which stops the direct bump of that type too.

The step 2 plan settles the mechanics (where the per-commit judgement lives, the version plan, and why the changelog is untouched: the version step runs no `nx release changelog`). One `nx release version <specifier>` call per level, as first planned, would commit and tag once per level. It keeps acceptance 3 and 5.

## Acceptance

1. A range whose only change moves a project to another root keeps only that project and its graph dependents (at the base) as candidates, for `--target=deploy` and for `--target=build --projects=tag:published`; no candidate is kept with the reason "Nx's verdict" for the move. Covered by a unit test in `npx nx test tools`, and shown by a dry run of the script on PR #3420's range (`87c3433~1..87c3433`): no "Nx's verdict" line, and no published package selected.
2. A range that removes a project keeps only the projects that depended on it at the base. Covered by a unit test.
3. (Step 2) A published package with no `fix`/`feat` commit affecting it inside the release range gets no version bump, even when such commits lie between its last tag and the range's start. Shown by a test or a dry run of the version step against such a history.
4. Every other rule in `release-affected.mjs` stays as it is; the existing tests stay green.
5. (Step 2) A published package whose own build inputs did not change gets no version bump, even when a `feat`/`fix` commit inside the release range touches a root file such as `tsconfig.base.json` or `nx.json` and the selection kept it through Nx's verdict.

## Settled questions

- Step 2, a `fix(deps)` change touching only the lockfile: it patches no package (acceptance 5: root files alone never bump). A dependency change in the package's own `package.json` is a file its build reads and still counts; step 2's tests cover both cases (manager's answer to request 2614).
