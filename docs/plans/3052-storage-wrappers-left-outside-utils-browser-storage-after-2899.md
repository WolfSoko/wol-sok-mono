# Plan: #3052 the app-session flag through utils-browser-storage

Spec: [docs/specs/3052-storage-wrappers-left-outside-utils-browser-storage-after-2899.md](../specs/3052-storage-wrappers-left-outside-utils-browser-storage-after-2899.md).

## Task 1: spec (red)

- File: `libs/features/lazy/bacteria-game/src/lib/support/twa-session.spec.ts`
  (new), covering acceptance 1 and 2.
- Run `npx nx test feat-lazy-bacteria-game --testPathPatterns=twa-session`:
  the case with the throwing `sessionStorage` access fails.

## Task 2: use the lib (green)

- File: `twa-session.ts`: `storage` parameter defaulting to `tabStorage()`,
  `readStored`/`writeStored` instead of both `try`/`catch` blocks.
- File: `CLAUDE.md`, rule 11: `sessionStorage` and `tabStorage()`.
- Checks: the lib's `test`, `typecheck-specs`, `lint`; `nx format:write`.
- Commit: `fix(feat-lazy-bacteria-game): 🐛 recognise the app where the browser withholds sessionStorage (#3052)`,
  with spec and plan.

## Task 3: PR

- PR to `main`, `Closes #3052`, listing each acceptance point with its
  result and which parts of the issue were already done or obsolete.
