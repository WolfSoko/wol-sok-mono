# Plan: the language and the avatar in a game-kit lib (step 2)

Spec: [`docs/specs/3218-step-2-the-language-and-the-avatar-in-a-game-kit-lib.md`](../specs/3218-step-2-the-language-and-the-avatar-in-a-game-kit-lib.md). Issue [#3218](https://github.com/WolfSoko/wol-sok-mono/issues/3218), step 2 of 2. One PR ("Part of #3218") on branch `3218-bacteria-game-kit`.

Before each commit, run `npx nx format:write` and lint the touched projects. Tasks 2–5 end with `nx run-many -t test,typecheck-specs,lint,lint-templates -p feat-bacteria-game-kit,feat-lazy-bacteria-game,feat-lazy-bacteria-wars-admin,feat-shared-bacteria-engine` green. Each behaviour change starts with a failing spec.

1. **Empty project.** Create `libs/features/bacteria-game-kit`, copied from `feat-bacteria-cloud`:
   - `project.json`: tag `feature:game-kit`, prefix `feat-bac-kit`, `build` with ng-packagr-lite, `test` with `coverage: true`;
   - the `tsconfig.*` files, `jest.config.ts`, a zoneless `src/test-setup.ts`, `ng-package.json` and `language/ng-package.json`;
   - `package.json`, `README.md`, and placeholder `src/index.ts` and `src/language.ts`.

   Add the aliases `@wolsok/feat-bacteria-game-kit` and `/language` to `tsconfig.base.json`, their skips to `workspace-federation.js`, and the prefix to `eslint.config.mjs`. Test: `nx test tools` and `nx lint feat-bacteria-game-kit`. Commit `chore(feat-bacteria-game-kit): add the game-kit lib for the language and the avatar`.

2. **`GameLanguage`.** Spec first, in the kit: it detects the browser's language, `setLanguage` chooses and `null` follows the browser again, and `locale` follows the language. These cases come from `i18n.service.spec.ts`. Then build `src/lib/game-language.ts` from `I18nService`'s language part and export it from `/language` and the index. `I18nService` injects it and delegates `language`, `locale` and `setLanguage`. A game spec shows that `GameLanguage.setLanguage('de')` switches `I18nService.t`. Commit `refactor(feat-bacteria-game-kit): keep the language the game speaks in GameLanguage`.
3. **The avatar.** `git mv` `social/avatar.component.ts`, `avatar-art.ts` and `avatar-art.spec.ts` into the kit's `src/lib/`. Spec first: without a `label`, the component reads "Avatar" in English and German. Its fallback then takes the kit's own constant through `GameLanguage`, and `social.avatar` leaves the game's `en`/`de` texts. The selector becomes `feat-bac-kit-avatar` in the 13 files that use it; the game's importers use the kit's index. Commit `refactor(feat-bacteria-game-kit): move the avatar out of the game lib`.
4. **`SPLASH_ID` into the engine's `/site`.** Move the constant to `libs/features/bacteria-engine/src/lib/site/splash.ts` and export it from `src/site.ts`. The game's `lib/splash.ts` imports it, and the game's `index.ts` and `legal.ts` keep re-exporting it. Test: the engine's and the game's suites, and `splash.spec.ts` unchanged. Commit `refactor(feat-shared-bacteria-engine): keep the splash id with the site's paths`.
5. **The admin leaves the game.**
   - Spec first: `AdminI18n.gridName` gives Low/Normal/High/Ultra and Niedrig/Normal/Hoch/Ultra from the admin's own `grids` texts, and an unknown id as itself.
   - Then `AdminI18n` injects `GameLanguage`. `admin-shell.component.ts` takes `SPLASH_ID` from `@wolsok/feat-shared-bacteria-engine/site`, and `player`/`profiles` take `AvatarComponent` from the kit.
   - The admin's `test-setup.ts` drops `gameTextsForSpecs`.
   - Delete `admin-kit.ts`, its alias and its federation skip. `.oxlintrc.json` drops `feature:lazy` from `feature:admin`.

   Tests: the admin suite, boundary lint, and `grep -r feat-lazy-bac-game libs/features/lazy/bacteria-wars-admin` empty. Commit `refactor(feat-lazy-bacteria-wars-admin): take the language and the avatar from the game kit, nothing from the game`.

6. **Docs.** Update root `CLAUDE.md` (Native Federation, the admin's sentence, Dependency Constraints), the kit's `CLAUDE.md` with its rules (`/language` for files the start loads; no Firebase, no game imports), the game lib's `CLAUDE.md` and `README.md` (i18n, social) and the cloud lib's `CLAUDE.md` where it names `admin-kit`. Run `npm run arch:diagrams`. Commit `docs(feat-bacteria-game-kit): document the game-kit lib`.
7. **Verify.**
   - `nx run-many -t test,typecheck-specs,lint,lint-templates,build -p feat-bacteria-game-kit,feat-lazy-bacteria-game,feat-lazy-bacteria-wars-admin,feat-shared-bacteria-engine,bacteria-game-remote` and `nx test tools`.
   - `nx build bacteria-game-remote -c production`: budgets and the three checks.
   - `nx show projects --affected --files=…` for a text file and a menu file.
   - `nx graph --file` for the edges.
   - The e2e as in spec acceptance 8: in CI, and locally if the emulator ports are free.

   Results go into the PR description, then review, merge request and deploy watch as the end-to-end role says. After the deploy, open the live site once and check that it loads.
