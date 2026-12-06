# Plan: Bacteria Wars stability follow-ups ([#3382](https://github.com/WolfSoko/wol-sok-mono/issues/3382))

Spec: [docs/specs/3382-fix-bacteria-wars-improve-stability.md](../specs/3382-fix-bacteria-wars-improve-stability.md)

1. **Privacy policy, test first.** `apps/bacteria-game-remote/src/app/privacy/privacy.component.spec.ts`:
   add a test that section 6 names Firebase Crashlytics in German and English
   (red). Then extend section 6 of `privacy.component.html` in both languages
   (green). Commit `fix(bacteria-game-remote): name Crashlytics in the app's privacy section`.
2. **Crashlytics in the app.** Root `build.gradle.kts`: plugin
   `com.google.firebase.crashlytics` 3.0.8 `apply false`; `app/build.gradle.kts`:
   apply it, add `implementation("com.google.firebase:firebase-crashlytics")`
   with a comment. `README.md` of the app and the Android section of `CLAUDE.md`:
   name Crashlytics. The SDK starts itself through its content provider, so the
   Java code doesn't change. Test: `android.yml` on the PR (no local SDK).
   Commit `feat(bacteria-wars-android): report app crashes to Crashlytics`.
3. **Checks.** `npx nx format:write`, `npx nx affected -t lint,lint-templates,test`.
4. **PR** to `main` with spec, plan and code, `Closes #3382`, the status table of
   the spec and the manual steps listed.
