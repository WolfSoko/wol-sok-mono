# Plan: release-affected: a root .gitignore change releases every app and package ([#3321](https://github.com/WolfSoko/wol-sok-mono/issues/3321))

Spec: `docs/specs/3321-release-affected-a-root-gitignore-change-releases-every-app-and-package.md`.

## 1. `gitignoreChanges`, test first

- `tools/ci/release-affected.test.mjs`: a `describe('gitignoreChanges')`
  with cases: no flip gives `[]`; a newly ignored and a newly un-ignored
  file both count; the result is sorted and holds each file once.
- Run `npx nx test tools`: red (no export).
- `tools/ci/release-affected.mjs`: export `gitignoreChanges(ignoredBefore,
  ignoredAfter)`, the symmetric difference, with its doc comment saying why.
- `npx nx test tools`: green.

## 2. The CLI refines a `.gitignore` change, test first

- `tools/ci/release-affected.test.mjs`, in `release-affected on the
  workspace`: a helper that writes a commit object on top of `HEAD` whose
  tree differs only in `.gitignore` (`git hash-object -w`, `git mktree`
  from `git ls-tree HEAD`, `git commit-tree -p HEAD`), and the script run
  in a temporary `git worktree` of it (with the checkout's `node_modules`
  and the script under test), since CI reads the inputs at the head.
  Cases:
  - `graphify-out/` appended: `--base=HEAD --head=<commit>` selects nothing
    for `--target=deploy` and for `--target=build
    --projects=tag:published`.
  - `/libs/public/spa-cdk-stack/*.md` appended: the published selection
    holds `spa-cdk-stack` and no other published package.
- Run: red (every candidate kept by `reads .gitignore`).
- `tools/ci/release-affected.mjs`: in `refinedFiles`, a modified root
  `.gitignore` goes through `ignoredFiles(ref, patternsRef)` for the head's
  tree with the base's and the head's patterns (`git show <ref>:.gitignore`
  into a temp file, `git read-tree` into a temp `GIT_INDEX_FILE`, `git
  ls-files -z -c -i -X <file>`), then `gitignoreChanges`: newly ignored
  files join the deleted files, newly un-ignored ones the changed files.
  Temp dirs removed in `finally`.
- Run: green. Check by hand the reasons on stderr for both commits.

## 3. Docs and checks

- Header comments of `release-affected.mjs` and its test; CLAUDE.md "What a
  release deploys": the root `.gitignore` counts as the files whose ignored
  state it flips (#3321).
- `npx nx format:write`, `npx nx affected -t lint,lint-templates,test`.
- `node tools/ci/release-affected.mjs --base=origin/main --head=HEAD
  --target=deploy` on the branch: lists only what the branch releases
  (`tools` changes deploy nothing).
- Commit: `fix(tools): count a root .gitignore change as the files it
  flips in release-affected` (spec, plan, code, tests, CLAUDE.md).

## 4. PR, review, test

- PR with `Closes #3321` and the acceptance list with results.
- Fresh subagent review against the spec; fix, post the review on the PR.
- Merge request once CI is green; after the merge, watch the CI/CD run on
  `main`: it releases nothing for this change.
