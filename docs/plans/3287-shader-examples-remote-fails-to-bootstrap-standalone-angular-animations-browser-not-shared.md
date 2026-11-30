# Plan: shader-examples-remote fails to bootstrap standalone: @angular/animations/browser not shared ([#3287](https://github.com/WolfSoko/wol-sok-mono/issues/3287))

Spec: `docs/specs/3287-shader-examples-remote-fails-to-bootstrap-standalone-angular-animations-browser-not-shared.md`.

## 1. Standalone e2e, red

- `apps/shader-examples-remote/project.json`: `serve-static` to
  `staticFilePath: dist/apps/shader-examples-remote`, `dependsOn:
  ["build"]`, `watch: false`, port 4203.
- `apps/shader-examples-remote/playwright.config.ts` (new): like
  fourier's, `nxServer('shader-examples-remote:serve-static', baseURL, …)`,
  `baseURL` `http://localhost:4203`, Chromium only.
- `apps/shader-examples-remote/e2e/shader-examples.spec.ts` (new): opens
  `/`, collects console errors and page errors, expects the title card
  "Some WebGl Shader Examples" visible and no error matching
  `Failed to bootstrap|Unable to resolve specifier`.
- `apps/shader-examples-remote/tsconfig.editor.json`: include
  `e2e/**/*.ts` and `playwright.config.ts`.
- Run the e2e without the fix: it fails with the bootstrap error.

## 2. The fix, green

- `tools/federation/workspace-federation.js`: `.patch(['@angular/platform-browser',
  '@angular/animations'], { includeSecondaries: { keepAll: true } })`, the
  comment saying why both.
- Rerun the e2e: passes. `npx nx run federation-shared-singletons:test`:
  green; of the four `remoteEntry.json` shared lists only the shader
  remote's changes (gains `@angular/animations/browser`).
- Run `npx nx run fourier-analysis-remote:e2e` (standalone check of
  fourier), probe the game's standalone build in a headless browser.
- `npx nx serve shader-examples-remote`: bootstraps (headless probe).
- `angular-examples:serve-all`: the shell's shader route shows the title
  card.
- Before the commit: `npx nx format:write`, `npx nx affected -t
  lint,lint-templates,test`.
- Commit: `fix(shader-examples-remote): bootstrap standalone again, keep
  @angular/animations secondaries shared` (spec, plan, e2e, config, fix).

## 3. PR, review, test

- PR with `Closes #3287`, the acceptance list with results.
- Fresh subagent review against the spec; fix, post the review.
- After the deploy: probe https://shader-examples.wolsok.de/ (acceptance 1).
