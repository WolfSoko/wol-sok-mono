# Plan: #3529 a favicon for wolsok.de

Spec: [docs/specs/3529-…](../specs/3529-portfolio-wolsok-de-a-cool-distinctive-favicon.md).

## Task 1: the icon and its links

- Test first, `apps/portfolio/src/app/app.component.spec.ts` › `index.html`:
  the head links exactly `favicon.ico` (`sizes="32x32"`), `favicon.svg`
  and `apple-touch-icon.png`, and each file exists in `public/`.
- `apps/portfolio/public/favicon.svg`: the master.
- `tools/portfolio/generate-icons.ts` and the target `icons` in
  `apps/portfolio/project.json`; run it for `favicon.ico` and
  `apple-touch-icon.png`.
- `apps/portfolio/src/index.html`: the three links.
- Commit: `feat(portfolio): give wolsok.de a wolf's head as its favicon (#3529)`,
  with spec and plan.

## Task 2: caching

- Test first, `apps/portfolio-cdk/src/portfolio.stack.spec.ts`: the no-cache
  upload includes the three icon files.
- `apps/portfolio-cdk/src/portfolio.stack.ts`: add `favicon.svg` and
  `apple-touch-icon.png` to `noCacheFiles`.
- Commit: `feat(portfolio-cdk): serve the portfolio's icons no-cache (#3529)`.

## Task 3: checks and PR

- `test`, `lint`, `typecheck-specs` of both projects, `tools` lint,
  typecheck and test, the production build of `portfolio`, and the built
  site opened in Chromium.
- PR to `main`, `Closes #3529`, with a picture of the icon and each
  acceptance point with its result.
