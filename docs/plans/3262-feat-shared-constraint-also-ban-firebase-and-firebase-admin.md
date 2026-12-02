# Plan: feat-shared constraint also bans @firebase/* and firebase-admin

Spec: [docs/specs/3262-feat-shared-constraint-also-ban-firebase-and-firebase-admin.md](../specs/3262-feat-shared-constraint-also-ban-firebase-and-firebase-admin.md)

1. **Spec and plan.** Commit `docs(tools): spec and plan for #3262`.
2. **Test first.** Add `@firebase/*`, `firebase-admin` and `firebase-admin/*` to `BANNED_PACKAGES` in `tools/ci/feat-shared-bans.test.mjs`; `npx nx test tools` fails on the missing entries (red).
3. **Ban them.** Add the three entries to the `feat-shared` constraint's `bannedExternalImports` in `.oxlintrc.json` and name the Firebase packages in CLAUDE.md's engine description. `npx nx test tools` turns green. Check by hand: a scratch file in `libs/features/bacteria-engine/src/` importing `@firebase/firestore`, `firebase-admin` and `firebase-admin/firestore` fails `npx nx lint feat-shared-bacteria-engine` on each; remove the file. Run `npx nx format:write` and `npx nx run-many -t lint`. Commit `chore(tools): ban @firebase/* and firebase-admin in feat-shared libs` together with step 2's test change (the hook runs the checks per commit, so the red step stays uncommitted).
