# Plan #3494: pin Renovate's npm below 12

1. **Test first.** `tools/ci/renovate-npm.test.mjs`: reads
   `.github/renovate.json`, asserts `constraints.npm` is `<12` (no range
   library: the root `package.json` lists no `semver`, and adding one would
   change the lockfile and release every app). Run
   `node --test tools/ci/renovate-npm.test.mjs`: red.
2. **The pin.** Add `"constraints": { "npm": "<12" }` to
   `.github/renovate.json`. Test green; `npx nx test tools`, format and lint
   of the root project.
   Commit: `fix(github): pin Renovate's npm below 12 for lockfile updates`
   (spec, plan, test and config together).
3. **PR, review, merge.** PR `Closes #3494`; comment the cause on #3494.
4. **Acceptance 3** after the merge: watch #3255 after Renovate's next run.
