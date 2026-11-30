# Plan #3286: functions back on the 1st-gen runtime

1. **Spec first**: in `apps/bacteria-wars-functions/src/package-json.spec.ts`
   add a test that `engines.node` is `22`, the only 1st-gen Node runtime, with
   the reason in a comment. Run `npx nx test bacteria-wars-functions`: red.
2. **Fix**: set `engines.node` to `"22"` in
   `apps/bacteria-wars-functions/package.json`. Test green.
3. **Renovate**: add a package rule to `.github/renovate.json`
   (`matchFileNames` the functions' `package.json`, `matchDepTypes`
   `engines`, `matchPackageNames` `node`, `enabled: false`, with a
   description naming #3286).
4. **Docs**: one line in `CLAUDE.md`'s Cloud Functions section on the pinned
   runtime and why.
5. Format, lint, `typecheck-specs`, then one commit
   `fix(bacteria-wars-functions): deploy on nodejs22, the only runtime its 1st-gen auth triggers run on (#3286)`
   with spec and plan, PR `Closes #3286`.
