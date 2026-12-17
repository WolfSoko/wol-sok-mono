# Spec #3449: move the shell's three in-app experiments into `libs/features/lazy`

## Goal

`angular-examples` keeps only shell code. The three experiments still inside
the app (`src/app/feature/lazy/`) become `feature:lazy` libs like the other
eleven, loaded through `@wolsok/feat-lazy-*` aliases:

| Route                    | Today (`apps/angular-examples/src/app/feature/lazy/`) | New lib (project = alias name)                                                    |
| ------------------------ | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| `/loadingWavePlayground` | `loading-wave-playground/`                            | `libs/features/lazy/loading-wave-playground`, `feat-lazy-loading-wave-playground` |
| `/performanceTests`      | `performance-test/`                                   | `libs/features/lazy/performance-test`, `feat-lazy-performance-test`               |
| `/thanosPlayground`      | `thanos-playground/`                                  | `libs/features/lazy/thanos-playground`, `feat-lazy-thanos-playground`             |

## Non-goals

- No change to what the pages do or look like; route paths, route data
  (`linkText`, `description`), `sitemap.xml`, the SEO spec and the portfolio's
  `EXPERIMENTS` stay as they are.
- No rewrite of the performance test's Akita store to signals: it moves as it
  is. Akita is still used by the shell (`bootstrap.ts`, `core.module.ts`) and
  two other lazy libs, so the move adds no dependency. The rewrite is raised
  to the manager as a follow-up.
- No budget change.

## Decisions

1. **One lib per experiment, set up like `feat-lazy-fluid-sim`** (#3443, the
   newest lazy lib): `project.json` with tag `feature:lazy`, `prefix` equal to
   the project name, an `@nx/angular:ng-packagr-lite` `build` (the shell's
   `esbuild` depends on `^build`, and a lazy lib without one fails the
   shell's build, as #3443 found), inferred Jest `test`, `tsconfig.json`,
   `tsconfig.lib(.prod).json`, `tsconfig.spec.json`, `ng-package.json`,
   `jest.config.ts`, `src/test-setup.ts` (zoneless), `README.md` and a
   `package.json` named `@wolsok/feat-lazy-…` with its peer dependencies.
   The path alias goes into `tsconfig.base.json`, the selector prefix into
   `eslint.config.mjs`' `selectorPrefixes`.
   Reason: the existing pattern; no generator run, since it writes options
   this workspace has moved away from (explicit `test` executor).
2. **Sources move with `git mv` into `src/lib/`**, history kept; `src/index.ts`
   exports only `routes` (as `feat-lazy-poisson` and `feat-lazy-web-gl` do),
   since the shell needs nothing else.
3. **Selectors take the lib's prefix**: `app-loading-wave-playground` →
   `feat-lazy-loading-wave-playground-page`, `app-wave-color-picker` →
   `feat-lazy-loading-wave-playground-color-picker`, `app-performance-test` →
   `feat-lazy-performance-test-page`, `app-thanos-playground` →
   `feat-lazy-thanos-playground-page`. No e2e or stylesheet names them
   (checked). Reason: `lint-templates` enforces the per-project prefix and a
   name after it (`-page`, as `feat-lazy-fluid-sim-page`).
4. **The Jest setup of the playground and performance test keeps what their
   specs need from the shell's**: Akita is ESM-only, so the performance-test
   lib's `transformIgnorePatterns` lets `@datorama/akita` through (as
   `feat-lazy-shader-examples` does).
5. **`info/` leaves the misleading `feature/lazy/` folder**: the home page is
   imported eagerly by `app-routing.ts`, so it moves to `src/app/feature/info/`,
   beside the shell's other features (`navigation/`, `main-toolbar/`), and
   `src/app/feature/lazy/` disappears. Reason: the issue allows it, and the
   folder name "lazy" is wrong for it.
6. **The architecture report is regenerated** (`npm run arch:diagrams`) in
   the same PR, so it lists the three libs.
7. **Federation**: no `workspace-federation.js` change. The new aliases are
   shared like the other lazy libs (`feat-lazy-fluid-sim` is not skipped),
   and only the lazy routes import them.

## Acceptance

1. `apps/angular-examples/src/app/feature/lazy/` no longer exists; the home
   page lives in `src/app/feature/info/`.
2. Every lazy route in `app-routing.ts` loads a `@wolsok/feat-lazy-*` (or
   other `@wolsok/feat-*`) alias or a remote; no relative `import()` is left.
3. `npx nx show projects --projects 'feat-lazy-*'` lists the three new
   projects with tag `feature:lazy`, and `docs/architecture/README.md` lists
   them with `angular-examples` as their only dependent.
4. `npx nx test` of the three libs and of `angular-examples` pass; the moved
   specs run in the libs (same count as before the move).
5. `lint`, `lint-templates` and `typecheck-specs` of the three libs and the
   shell pass.
6. `npx nx build angular-examples -c production` passes, including
   `check-lazy-shaders.mjs`, `check-import-map.mjs` and the unchanged budgets.
7. `seo.service.spec.ts` passes unchanged; the shell's e2e
   (`loading-wave-playground.spec.ts` and the rest) stays green in CI.

## Open questions

None.
