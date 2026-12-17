# Plan #3449: move the shell's experiments into lazy libs

Spec: [`docs/specs/3449-move-shell-experiments-into-lazy-libs.md`](../specs/3449-move-shell-experiments-into-lazy-libs.md).
Each task is one commit; before each: `npx nx format:write` and
`npx nx affected -t lint,lint-templates`.

1. **Spec and plan** (`docs(angular-examples): …`): these two files.
2. **Thanos playground lib** (`refactor(feat-lazy-thanos-playground): …`):
   lib scaffold copied from `feat-lazy-fluid-sim`; `git mv` of
   `thanos-playground/` into `src/lib/`; `src/index.ts` exports `routes`;
   selector `feat-lazy-thanos-playground`; alias in `tsconfig.base.json`,
   prefix in `eslint.config.mjs`; `app-routing.ts` imports the alias.
   Tests: `nx test feat-lazy-thanos-playground` (the moved spec),
   `nx test angular-examples`.
3. **Performance test lib** (`refactor(feat-lazy-performance-test): …`):
   same, with `state/`; Jest lets `@datorama/akita` through. It has no spec
   today: add a small component spec that renders the page with its store,
   so the lib's `test` checks the move (and `passWithNoTests` does not hide
   it). Tests: `nx test feat-lazy-performance-test`.
4. **Loading wave playground lib** (`refactor(feat-lazy-loading-wave-playground): …`):
   same, with `example-shaders/` and all specs; selectors
   `feat-lazy-loading-wave-playground` and
   `feat-lazy-loading-wave-playground-color-picker` (template and spec host
   updated). Tests: `nx test feat-lazy-loading-wave-playground`.
5. **Home page out of `feature/lazy`** (`refactor(angular-examples): …`):
   `git mv src/app/feature/lazy/info src/app/info`, import in
   `app-routing.ts`. Tests: `nx test angular-examples`.
6. **Architecture report** (`docs(tools): …`): `npm run arch:diagrams`.
7. **Checks**: `npx nx affected -t test,lint,lint-templates,typecheck-specs`,
   `npx nx build angular-examples -c production` (budgets,
   `check-lazy-shaders.mjs`, `check-import-map.mjs`); e2e in CI.
