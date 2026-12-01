# Plan: angular-examples: the layout fills the screen height, the version number sits at the bottom ([#3345](https://github.com/WolfSoko/wol-sok-mono/issues/3345))

Spec: `docs/specs/3345-angular-examples-layout-does-not-fill-the-screen-height-version-number-not-at-the-bottom.md`.

All paths below `apps/angular-examples/` unless they start with `docs/`.

## 1. The layout e2e spec, test first (red)

- `e2e/po/angular-examples.page.ts`: locators `appVersion` (`.app-version`)
  and `pageContent` (`.page-content`), plus a helper that reads the
  document's scroll height and the viewport height.
- `e2e/layout.spec.ts` (fixture `./fixtures/page-diagnostics`), one
  `describe` per viewport, 1280 × 720 and 390 × 844 (`test.use({ viewport })`):
  - short pages (`/performanceTests` at both sizes, `/gravityWorld` at
    mobile width): the version
    number's bounding box ends at `window.innerHeight` (±1 px) and
    `document.documentElement.scrollHeight <= innerHeight` (acceptance 1);
  - long page (`/home`): the version's top is at or below the bottom of
    `.page-content`, its bottom is the document's scroll height, and neither
    `.page-content` nor `.mat-sidenav-content` has `scrollHeight >
    clientHeight` (acceptance 2);
  - mobile only: on `/performanceTests` resize 390 × 780 → 844 → 780 and
    check after each that the version ends at `innerHeight` and the document
    does not scroll (acceptance 3).
  - Each test waits for the app to have started (the splash gone, as
    `splash.spec.ts` waits) before measuring.
- Run against a dev server on a free port (L899):
  `npx nx run angular-examples:serve --port=<p>`, then
  `cd apps/angular-examples && BASE_URL=http://localhost:<p> npx playwright test e2e/layout.spec.ts`.
  Expect the short-page and resize tests to fail today.
- No commit yet (red).

## 2. The shell grid's minimum height (green)

- `src/app/app.component.scss`:
  - `:host`: drop `height: 100%`, keep `display: block`.
  - `.page-grid`: replace `height: 100%` with `min-height: 100vh;
    min-height: 100dvh;` and a comment on why `dvh` with the `vh` fallback.
  - small screens: `grid-template-rows: variables.$main-toolbar-height__small 1fr auto`.
  - `.content-section` stays untouched (#3268).
- Rerun `e2e/layout.spec.ts` (green) and `e2e/splash.spec.ts` (green,
  acceptance 4) on Chromium and Firefox.
- Check the production build keeps both declarations (the minifier must not
  drop the `vh` fallback): grep the built `styles`/main CSS for `100dvh`
  and `100vh`.
- Checks: `npx nx format:write`, `npx nx affected -t lint,lint-templates`,
  `npx nx test angular-examples`, `npx nx build angular-examples -c production`.
- Commit: `fix(angular-examples): fill the screen height so the version number sits at the bottom`
  (spec, plan, e2e spec, page object, SCSS).

## 3. Running app check (acceptance 5)

- Screenshots of `/performanceTests` at 1280 × 720 and 390 × 844 and of
  `/home` scrolled to the end, before and after, attached to the PR.

## 4. PR, review, merge

- PR to `main` with `Closes #3345`, acceptance list with results, the
  screenshots.
- Fresh-subagent review of the diff against the spec; fix, post the review.
- Merge request, squash merge, watch the CI/CD run on `main` until the
  angular-examples deploy leg is green, set `status:done`.
