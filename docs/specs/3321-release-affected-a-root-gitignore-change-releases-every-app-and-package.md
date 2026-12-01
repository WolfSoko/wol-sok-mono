# Spec: release-affected: a root .gitignore change releases every app and package ([#3321](https://github.com/WolfSoko/wol-sok-mono/issues/3321))

## Goal

A commit that changes only the root `.gitignore` releases nothing, unless
the change ignores or un-ignores a file that a release task reads.

## Today

- `nx show target inputs <project>:<target>` lists five root files for every
  task, whatever its inputs say: `.gitignore`, `.nxignore`, `nx.json`,
  `tsconfig.base.json` and `version.json` (checked on `portfolio:build`).
  `tools/ci/release-affected.mjs` keeps a candidate whose task closure reads
  a changed file, so a change to the root `.gitignore` keeps every candidate
  ("kept <project>: reads .gitignore"). That happened on PR #3320
  (`graphify-out/` added) and on #3275 and #2707 before it.
- Nx and the release tasks do read the file, but only for the files it
  ignores:
  - Nx leaves an ignored file out of its file map, so a task's inputs no
    longer hash it.
  - The asset copy of `@nx/js` (`CopyAssetsHandler`, used by `@nx/js:tsc`,
    `@nx/js:swc` and `@nx/esbuild:esbuild`) adds the root `.gitignore` and
    `.nxignore` to its ignore list and skips a matching asset. The published
    packages `nx-aws-cdk-v2` and `spa-cdk-stack` build with `@nx/js:tsc` and
    copy `*.md`, `LICENSE` and more as assets, so a pattern such as `*.md`
    would drop their READMEs from the package.
- No other build or deploy tool in the workspace reads the root
  `.gitignore` (no Tailwind; Firebase, ng-packagr, Vite and Angular's builder
  do not).

## Decisions

1. **A change to the root `.gitignore` counts as the files whose ignored
   state it flips.** For a `--base`/`--head` range where the file was
   modified, `release-affected.mjs` lists the files of the head's tree that
   the base's `.gitignore` ignores and those the head's ignores, in place of
   `.gitignore`. A file only the head ignores counts as deleted: CI reads the
   inputs on a checkout of the head, where Nx no longer sees the file, so it
   is in no input set, and the deletion rule (#3054) keeps its project, the
   project's dependents and the candidates reading files of it (a file
   outside every project keeps Nx's verdict). A file only the base ignores
   counts as changed: Nx sees it at the head. A change that flips no tracked
   file (a pattern for an untracked folder such as `graphify-out/`) counts as
   nothing. Reason: the
   issue proposes to drop the file always, as a file no release task reads;
   that is wrong for the asset copy above, which would then ship a changed
   package unseen. Narrowing the change to what it touches follows the
   script's rule to keep every candidate it cannot judge, and the same shape
   as `tsconfigBaseChanges` (#3041), which narrows a `paths` change to the
   files its aliases point to.
2. **Git does the matching.** The head's tree is read into a temporary
   index (`GIT_INDEX_FILE`, `git read-tree <head>`), and `git ls-files -z -c
   -i -X <patterns>` lists the files each side's patterns ignore. Reason:
   Git's own gitignore semantics (anchors, directories, negation) with no
   new dependency; the npm `ignore` package that Nx uses is no direct
   dependency, and adding one would change the root `package.json` and the
   lockfile, which keep Nx's verdict and release everything. Only the head's
   files count: a file only at the base is deleted, and deletions already
   count for their project (#3054); a file added at the head is a changed
   file already.
3. **The decision lives in a pure, exported function** `gitignoreChanges(
   ignoredBefore, ignoredAfter)`, which returns `{ changedFiles,
   deletedFiles }`, each sorted; the git calls stay in the CLI part. Reason: the selection is unit
   tested without Git, as `tsconfigBaseChanges` is.
4. **Where Git fails, the file counts as itself.** `refineChange` already
   counts a change as the file itself when its refinement throws, which
   keeps every candidate, as today.
5. **The script header, the test header and CLAUDE.md** ("What a release
   deploys") name the rule.

## Non-goals

- `.nxignore`: Nx and the asset copy read it the same way, so the same
  narrowing would fit, but the issue names only `.gitignore`. It is raised
  as a follow-up.
- Nested `.gitignore` files: they lie inside a project, count for it, and
  the asset copy does not read them.
- Untracked files a build generates (say a generated `version.ts`): the
  release runs on a clean checkout, and a generated file is rebuilt either
  way; only tracked files count.
- The `--files=` mode, which has no base to compare: a listed `.gitignore`
  still counts as itself.
- How `nx release version` picks packages (#3020) and deleted files matched
  against input globs (#3087), as the issue says.

## Acceptance

1. A range whose only change is a root `.gitignore` pattern that ignores no
   tracked file keeps no deployable (`--target=deploy`) and no published
   package (`--target=build --projects=tag:published`).
2. A range whose `.gitignore` change ignores a tracked file a task reads
   keeps the candidates reading that file (say `*.md` under
   `libs/public/spa-cdk-stack/` keeps `spa-cdk-stack` among the published
   packages).
3. `npx nx test tools` covers both: `gitignoreChanges` as a unit, and the
   CLI on the workspace with a range built from a commit object that only
   changes `.gitignore` (written with `git commit-tree`), run in a temporary
   worktree of that commit, since CI reads the inputs at the head.
4. Every other rule stays: `nx.json`, the root `package.json`, the lockfile
   and the root `tsconfig*.json` keep Nx's verdict, the lint-only configs
   stay dropped, and the existing tests stay green.

## Open questions

- Should `.nxignore` get the same rule in this PR? Proposed: no, a
  follow-up (see Non-goals).
