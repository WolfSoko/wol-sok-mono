# Plan #3431: fix the high `@grpc/grpc-js` advisories by moving to Firebase 13

Spec: [docs/specs/3431-nightshift-npm-audit-high-grpc-js.md](../specs/3431-nightshift-npm-audit-high-grpc-js.md)

One PR, branch `3431-npm-audit-high-grpc-js`, off `main`. Before each commit run `npx nx format:write` and `npx nx affected -t lint,lint-templates`. Long Nx runs and commits go to the background, with their output in a scratch file.

## 0. Baseline (not committed)

- `npm ci` on `main`, then save `npm audit --json`, `npm ls @grpc/grpc-js --all` and a copy of `package-lock.json` to the scratchpad.

## 1. Bump the versions

- Files: `package.json`, `apps/rollapolla-analog/package.json`, `libs/features/lazy/bacteria-game/package.json`, `libs/shared/analytics/package.json`, `libs/shared/firebase-emulator/package.json` (`firebase` → `13.5.1`); `package.json`, `apps/rollapolla-analog/package.json`, `libs/features/api/auth/package.json`, `libs/features/lazy/bacteria-game/package.json`, `libs/shared/data-access/package.json` (`@angular/fire` → `22.0.0`).
- `npm install` at the root regenerates `package-lock.json`. `npm install --package-lock-only --force` and `npm update firebase --package-lock-only --force` in `libs/shared/data-access` regenerate its lockfile (spec D4).
- Checks: acceptance 1–4. The one-off lockfile diff script compares the `packages` maps (added, removed, changed) and lists the names.
- Commit: `fix(deps): move to firebase 13.5.1 and @angular/fire 22.0.0 for the @grpc/grpc-js advisories` (the commit also carries the spec and plan).

## 2. Verify

- `npx nx affected -t lint,lint-templates,typecheck,typecheck-specs,test,build -c=ci` in the background (acceptance 5). Fix any type error the new SDK brings, each in its own commit with a scope of the project it touches.
- Found here: the federated production builds failed `check-import-map.mjs` on `@angular/fire`'s deep `rxjs/internal` imports. Share them in `tools/federation/workspace-federation.js` and note it in `CLAUDE.md` (spec D3a). Commit: `fix(tools-federation): share the rxjs internals @angular/fire 22 imports`.
- `npx nx run rollapolla-analog:check-function-install` once `build` is done, since it is the install that would refuse a peer conflict.
- Emulator targets (`test-emulator`) need Java. If the session has none, CI covers them.

## 3. PR, review, test, merge

- PR against `main` with `Closes #3431`, the spec, the plan, the release impact (D5) and the acceptance results. Comment `@coderabbitai review`.
- A fresh subagent reviews the diff against the spec. Fix its findings and post the review on the PR.
- Once CI is green on the head, file a `merge` request, squash-merge after approval and watch the CI/CD run on `main` through the release and deploy jobs.
