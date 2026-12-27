# Plan #3459: type checks on the TypeScript 7.1 `tsc`

Spec: `docs/specs/3459-adopt-typescript-7-1-tsc-for-type-checks-hybrid-with-typescript-typescript6.md`. One PR.

1. **Guard, then aliases.** Write `tools/ci/typescript-hybrid.test.mjs` and see it fail on TypeScript 6.0.3. Set both aliases in `package.json`, update the lockfile, `npm ci`; the test passes. Commit `chore(deps): run type checks on the TypeScript 7.1 tsc`, together with task 2, so no commit has failing type checks.
2. **Code for TypeScript 7.** `crossOrigin = 'anonymous'` in `mnist-data.service.ts`, `skipLibCheck` in `libs/fib-wasm/tsconfig.json`. Check: `nx run-many -t typecheck,typecheck-specs,typecheck-tools`.
3. **Docs.** `CLAUDE.md` (stack, spec typecheck), `docs/GETTING_STARTED.md` (`tsdk`), the comments of `tools/nx/typecheck-specs.mjs`. Commit `docs(tools): describe the two TypeScript versions`.
4. **Whole run.** `nx run-many -t build,typecheck,typecheck-specs,typecheck-tools,test`, lint and `format:check`; times into the PR.
