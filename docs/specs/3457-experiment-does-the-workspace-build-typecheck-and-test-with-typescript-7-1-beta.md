# Spec #3457: does the workspace build, typecheck and test with TypeScript 7.1 beta?

## Goal

Find out, as an experiment, which projects of the workspace build, typecheck and test when `typescript` is the 7.1 beta (`7.1.0-beta`, npm tag `beta`) instead of 6.0.3, and report per project what works and what breaks, with cause and what a fix would need.

## Non-goals

- No TypeScript bump on `main`: `package.json` and `package-lock.json` stay on 6.0.3. The experiment runs on a throwaway checkout and is never committed.
- No fixes of what breaks; each important one becomes a follow-up (to the manager, not filed by this session).
- The 7.1 RC and `next` builds are not tried.

## Decisions

- **Override**: Angular 22.3 (`@angular/compiler-cli`, `@angular/build`, `ng-packagr`) declares `typescript >=6.0 <6.1`. The experiment installs with `npm install typescript@7.1.0-beta --save-exact` under the root `.npmrc`'s `legacy-peer-deps=true`, and, where that leaves a nested 6.0 copy, an `overrides` entry `"typescript": "7.1.0-beta"`, so every package resolves the same one. Reason: a single TypeScript in the tree is what "the workspace on 7.1" means.
- **Scope of runs**: `build`, `typecheck`, `typecheck-specs`, `typecheck-tools`, `test` (Jest and Vitest) and `lint` (oxlint type-aware) over all projects with `--skip-nx-cache --nxBail=false`, `e2e` and `deploy` excluded. Runs that take longer than the session allows are reported as not run.
- **Baseline**: the same targets on 6.0.3 come from the green `main` CI; a project failing on 6.0.3 locally for an environmental reason (no Android SDK, no emulator) is marked "not comparable".
- **Report**: committed as `docs/reports/3457-typescript-7-1-beta.md` and posted as a comment on #3457. The PR carries spec, plan and report only.

## Acceptance

1. The report names the TypeScript version tried and the override used, with the peer-dependency warnings of the install.
2. A table per project: build / typecheck / test as works, breaks or not run.
3. Each break carries its error lines, its cause, and the fix it needs (an Angular release, an Nx release, a code change, a tool swap).
4. Results are grouped by area: Angular compiler (ngc), Nx executors and inferred targets, ng-packagr libs, esbuild apps, Native Federation, `tsx` scripts, the `tools` project, lint.
5. The comment on #3457 holds the report.
6. `main` gets no TypeScript change.

## Open questions

- Whether `@angular/compiler-cli` loads at all on 7.1: its `typescript` import expects the TS 5/6 JS API (`ts.createProgram`), which the 7.x package may no longer export. The experiment answers it.
