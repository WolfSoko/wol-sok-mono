# Plan #3250: migrate rollapolla-analog and pacetrainer to Analog 3

Spec: `docs/specs/3250-migrate-rollapolla-analog-and-pacetrainer-to-analog-3-drops-marked.md`.
One PR, branch `claude/epic-allen-ft77rh`, `Closes #3250`.

## 1. Spec and plan

- Files: this plan, the spec.
- Commit: `docs(rollapolla-analog): spec and plan for Analog 3 (#3250)`.

## 2. Packages

- Root `package.json`/`package-lock.json`: `@analogjs/router`,
  `@analogjs/vite-plugin-angular`, `@analogjs/vite-plugin-nitro`,
  `@analogjs/platform`, `@analogjs/vitest-angular` to `3.1.0`; remove
  `@analogjs/content`, `marked`, `marked-gfm-heading-id`, `marked-highlight`,
  `marked-mangle`, `prismjs` (`npm uninstall` / `npm install -E`, so only the
  Analog subtree of the lock moves).
- `apps/rollapolla-analog/package.json`, `apps/pacetrainer/package.json`:
  peers at 3.1.0, add `@analogjs/vite-plugin-angular` and
  `@analogjs/vite-plugin-nitro`.
- Tests: none on their own; the build of task 3 is the check.
- Commit together with task 3 (the old config does not build on 3.x).

## 3. Separated plugins, shared Nitro settings

- New `tools/vite/firebase-ssr-nitro.mts`: returns the `nitro()` plugin with
  the Firebase function settings both apps share (prerender `/`, preset
  `firebase`, Node 22, gen 2, `europe-central2`, 100 instances).
  `tools-vite` has no test target; the builds below are its check.
- `apps/*/vite.config.ts`: `analog()`, `angular({ inlineStylesExtension:
  'scss' })`, `firebaseSsrNitro()`.
- Check: `npx nx run-many -t build -p rollapolla-analog pacetrainer`; the
  generated server `package.json` of each lists no `marked*` and no
  `@analogjs/content` 2.x.
- Commit: `feat(rollapolla-analog): migrate to Analog 3, dropping marked (#3250)`
  (scope one of the two apps; the body names both).

## 4. Deploy comments

- `apps/*/src/firebase-deploy.spec.ts`: the comment names the general reason
  for `--legacy-peer-deps=false` (the lock written under `npx nx` lacks
  required peers) instead of `@analogjs/content`'s `marked-highlight`.
- Folded into the commit of task 3.

## 5. Verify

- `npx nx format:write`, `npx nx affected -t lint,lint-templates`,
  `npx nx run-many -t test,typecheck-specs -p rollapolla-analog pacetrainer
  shared-data-access shared-analytics tools-vite`.
- Strict install of each server folder (`npm install --omit dev
  --legacy-peer-deps=false`), then serve each with
  `tools/perf/serve-firebase-function.mjs` and check `/`, rollapolla's
  `/sitemap.xml` and a 404 page.
- Results per acceptance point into the PR description.
