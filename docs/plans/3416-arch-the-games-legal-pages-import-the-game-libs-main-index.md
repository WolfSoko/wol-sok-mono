# Plan #3416: the game's legal pages import the game lib's main index

Spec: `docs/specs/3416-arch-the-games-legal-pages-import-the-game-libs-main-index.md`.

1. **Lint guard first (red).** Add `apps/bacteria-game-remote/src/app/{legal,privacy,impressum}/*.ts`
   to the override in `.oxlintrc.json` that bans `@wolsok/feat-lazy-bac-game`;
   `npx nx lint bacteria-game-remote` fails on the four imports.
2. **Exports and imports (green).** `libs/features/lazy/bacteria-game/src/start.ts`
   exports `SPLASH_ID`, `buyMeACoffeeUrl`, `GameAds`, `StatsConsent` and the type
   `AdNetworkName` (its doc comment says why). `legal-page.ts`,
   `impressum.component.ts`, `privacy.component.ts` and
   `privacy.component.spec.ts` take the site constants from the engine and the
   rest from `/start`. Lint, `test` and `typecheck-specs` of the app pass.
   Commit with step 1: `refactor(bacteria-game-remote): keep the legal pages off the game lib's index`.
3. **Build check, test first.** `tools/bacteria-game/check-light-legal-pages.test.mjs`
   (fixtures from `dist-fixture.mjs`: passes, fails on a game or Firestore
   source behind a static import, ignores one behind `import()`, exits 2 for a
   missing page chunk or source map), then `check-light-legal-pages.mjs` on
   `importedScripts`/`leakedSources`. Append it to the `build` command in
   `apps/bacteria-game-remote/project.json` (and the comment list in
   `eager-sources.mjs`). `npx nx test tools` passes.
   Commit: `feat(tools): fail the game's build when a legal page reaches the game or Firebase`.
4. **Measure.** `npx nx run bacteria-game-remote:build -c production`: budgets
   pass, the new check passes, and the static imports of both route chunks are
   listed in the PR (before/after).
5. **CLAUDE.md.** One sentence on the legal pages taking the lib only through
   `/start` and the new check, in the `bacteria-game-remote` bullet.
