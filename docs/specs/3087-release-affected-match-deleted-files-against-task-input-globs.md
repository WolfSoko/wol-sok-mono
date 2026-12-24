# Spec #3087: release-affected: match deleted files against task input globs

Issue: [#3087](https://github.com/WolfSoko/wol-sok-mono/issues/3087), a
follow-up of [#3054](https://github.com/WolfSoko/wol-sok-mono/issues/3054).

## Why the script cannot simply trust `nx affected` today, and what it can trust

By default Nx 23.3 selects whole **projects**: a changed file that is an input
of any target, `lint` included, makes the project affected for `deploy` too.
That is why `tools/ci/release-affected.mjs` filters Nx's list by the inputs of
the deploy task
([#2888](https://github.com/WolfSoko/wol-sok-mono/issues/2888)). It reads them
with `nx show target inputs`, which names existing files only, so a deleted
file is guessed at by its project.

Nx 23.3 also has a **task** selection, behind `NX_LEGACY_AFFECTED=false` and
the default from Nx 24. It matches each changed path, existing or not, against
the input globs of each task, and `nx affected --explain=<file>` writes which
file matched which task. So the globs need no expanding of our own: Nx's
inputs can be relied on, through this mode.

Its selection alone is not enough for a release, for three measured reasons:

- A change to a dependency task's input reaches `deploy` only where `deploy`
  declares the dependency's outputs as an input (`dependentTasksOutputFiles`).
  `tools/version-handling/**` is an input of `angular-examples:generate-version`,
  which the build of `angular-examples-cdk` and `portfolio-cdk` runs; Nx's
  task selection for `deploy` names neither.
- A deleted `project.json` selects every task, which is what
  [#3421](https://github.com/WolfSoko/wol-sok-mono/issues/3421) removed.
- It counts a `.gitignore`, `tsconfig.base.json` or version-only
  `package.json` change for every reader; the script narrows those first.

So the script keeps its rules and takes one thing from Nx: which of the
changed and deleted files each task reads.

## Goal

A deleted file counts for exactly the candidates whose task, or a task it
depends on, has an input glob matching it. No deploy is skipped because only
deleted files matched a glob, and a deleted spec no longer deploys anything.

## Non-goals

- Running CI's `nx affected` calls, or choosing the candidates, in the task
  mode: a topic of its own.
- The root files that keep Nx's verdict, a deletion outside every project
  (Nx's verdict), and how `.gitignore`, `tsconfig.base.json` and version bumps
  are narrowed.
- `.nxignore` ([#3324](https://github.com/WolfSoko/wol-sok-mono/issues/3324)).

- A deletion whose glob or dependency the same range removes too, in a
  deploy without its own `project.json` among its inputs, or in a later commit
  of a version bump. The inputs are the head's, as they are for changed files.

- A project Nx's own list leaves out, since the script only filters that list:
  the former owner of a folder the range makes a project of its own, where
  every change lies in that folder and the owner reads it by path, not by
  import; and the readers of a tracked file `.gitignore` matches, where nothing
  else of theirs changes. Both were so before.

## Decisions

- **Read files come from `nx affected --explain`.** `readInputs(candidates,
  target, files)` makes one task graph of the candidates (`nx run-many
  --graph`), then one `nx affected -t <every target in it> --stdin
  --explain=<file>` with `NX_LEGACY_AFFECTED=false`. A project reads a file
  when any task in its closure has an `input-file` reason for it. Tasks are
  matched by project and target, since Nx's inputs do not depend on the
  configuration. Two Nx calls (about 6 s) replace one or two per project and
  task.
- **The candidates stay the legacy mode's**, pinned with
  `NX_LEGACY_AFFECTED=true` for that call: from Nx 24 the default is the task
  selection, which would drop the CDK stacks before the filter (found in
  review). The workspace tests run the script under Nx 24's default.
- **Only `input-file` reasons count.** A `deleted-project-configuration`
  reason (every task) and the npm reasons stay out: the script has rules for
  both.
- **A deletion in a project that still exists counts by glob alone.** The
  owner, its dependents and "reads files under its root" no longer count by
  themselves: `production` and `^production` name the same files, without
  the specs.
- **A deletion in a project the range removes or moves counts by glob or by
  the graph at the base**, as since #3421: the head's globs no longer name the
  old root. The same holds where the range makes a project of the file's folder
  (found in review). So the rule compares the root holding the path at the base
  with the one holding it at the head.
- **`release-bumps.mjs` reads through the same function**, with the files of
  all judged commits in one call, so versions and deploys follow one rule.
- **Ignored paths are matched in a worktree.** Nx drops a path the root
  `.gitignore` ignores before it matches any glob. Where the files hold one (a
  range that stops tracking and ignores a file), the call runs in a worktree
  of the head with an empty `.gitignore`. Found while building.
- **What cannot be read keeps the candidate.** A failing Nx call or an
  explanation of another shape gives `undefined`, as a failing read does
  today, so an Nx update that changes the format over-deploys and says so on
  stderr. A workspace test fails first.

## Acceptance

1. A range that only deletes `tools/version-handling/**` keeps
   `angular-examples-cdk` and `portfolio-cdk`, and no candidate that does not
   read the folder.
2. A deleted spec of a lib deploys and publishes nothing; a deleted source of
   it keeps the same candidates as a change to it.
3. A moved or removed project counts as before (#3421's tests).
4. A failing read or an unknown explanation format keeps the candidates.
5. For changed files the selection is unchanged: old and new script agree on
   the files of recent releases, apart from deletions explained by 1 and 2.
6. `npx nx test tools`, lint and format pass; CLAUDE.md's "What a release
   deploys" describes the rule.

7. A file the range deletes or stops tracking and ignores in the same range
   still counts for its readers.

## Open questions

None.
