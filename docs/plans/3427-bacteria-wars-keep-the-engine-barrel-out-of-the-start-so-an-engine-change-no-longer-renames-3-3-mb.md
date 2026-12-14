# Plan #3427: keep the engine barrel out of the game's start

Spec: `docs/specs/3427-bacteria-wars-keep-the-engine-barrel-out-of-the-start-so-an-engine-change-no-longer-renames-3-3-mb.md`.
Branch `claude/epic-allen-p8vaqw`, one PR to `main`.

1. **Build guard first (red).** Extend `tools/bacteria-game/check-stable-chunks.mjs`
   with the two rules of decision 5; cases in `check-stable-chunks.test.mjs`
   (start chunk with an engine state source fails, with `lib/site/` passes;
   Firebase chunk importing an engine chunk fails). Run it on the current
   build: fails. Commit `test(tools): ...` together with the check
   (`feat(tools): fail the game build when the start holds engine code`).
2. **Engine entries.** `src/site.ts`, `src/texts.ts`, `src/guards.ts`, their
   `ng-package.json`, `tsconfig.base.json` paths; drop the names from
   `src/index.ts`; extend `entries.spec.ts` (and `engine-bundle.spec.ts` if it
   lists entries); move every consumer's import (codemod over `apps/`,
   `libs/`, `tools/`); `workspace-federation.js` skip list; engine
   `CLAUDE.md`. Tests: `nx test feat-shared-bacteria-engine`, lint, the
   engine and game builds. Commit `refactor(feat-shared-bacteria-engine): ...`.
3. **Storage split.** `stored-values.ts`, `device-storage.ts`, `game-storage.ts`
   slimmed, imports updated, `LocalGameStorage implements StoredValues`.
   Tests: game lib specs for storage, settings, install offer, films.
   Commit `refactor(feat-lazy-bacteria-game): ...`.
4. **CloudConnection.** New service with its spec (use, take, late project
   refused, same db accepted), `GameCloud` and `provideGameCloud` on it,
   `/start` re-export with its reason. Tests: `game-cloud.spec.ts`,
   `feature-toggles.service.spec.ts`. Commit `refactor(feat-lazy-bacteria-game): ...`.
5. **Measure and document.** Production build: the check passes; #3393's
   method gives the numbers for the PR; root `CLAUDE.md` lines. Commit
   `docs(...)` or with step 4.
6. Format, `nx affected -t lint,lint-templates,test,typecheck-specs,build`,
   PR, review, test, merge request.
