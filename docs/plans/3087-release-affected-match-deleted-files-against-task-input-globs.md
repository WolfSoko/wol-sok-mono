# Plan #3087: release-affected: match deleted files against task input globs

Spec: [docs/specs/3087-…](../specs/3087-release-affected-match-deleted-files-against-task-input-globs.md)

1. **Selection rule, test first** (`tools/ci/release-affected.test.mjs`, then
   `release-affected.mjs`): a deletion in an existing project counts only
   where `inputsOf` holds the file; in a removed project also for the owner
   and its dependents at the base. Adjust the #3054 cases that expected
   dependents of a deleted file by graph.
2. **Reading, test first**: pure `filesReadBy(closures, explanation)` with
   cases for the closure, configurations, other reason kinds and an unknown
   format; `readInputs(candidates, target, files)` on `run-many --graph` and
   `affected --explain`; remove `tasksOf`, `taskInputs` and the pool.
   Workspace cases for acceptance 1 and 2.
3. **`release-bumps.mjs`**: collect the judged commits' files first, read
   once, then judge; its tests stay green.
4. **Compare** old and new script on the files of recent release ranges
   (acceptance 5); result in the PR.
5. **CLAUDE.md**: "What a release deploys". Then `npx nx format:write`,
   `npx nx test tools`, `npx nx affected -t lint,lint-templates`.

Commits: `docs(tools)` for spec and plan, `fix(tools)` for 1 to 3 and 5.
