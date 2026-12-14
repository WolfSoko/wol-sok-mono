# Plan #3198: resolveFolderIndex owns the pages' no-cache upload and dot-folder check

Spec: [docs/specs/3198-…](../specs/3198-spa-cdk-stack-let-resolvefolderindex-own-the-prerendered-pages-no-cache-upload-and-dot-folder-check.md)

1. **Page discovery in the lib.** `libs/public/spa-cdk-stack/src/lib/spa/folder-index-pages.ts`: `folderIndexPages(buildOutputPath)` (moved from portfolio's `prerenderedPages`) and `resolvableFolderIndexes(buildOutputPath)`, the pages' `index.html` paths after the dot check (moved from `resolvablePages`, on `servesFolderIndex`). Spec first: `folder-index-pages.spec.ts` (moved cases from `prerendered-pages.spec.ts`).
2. **Construct uses it.** `spa.construct.ts`: with `resolveFolderIndex`, add `<page>/index.html` of every page to the no-cache files, after the check. Specs first in `stack-spa.spec.ts`: acceptance 1–4 (a fixture build folder written to a temp dir).
3. **Portfolio sets only the flags.** Remove `apps/portfolio-cdk/src/prerendered-pages.ts` and its spec, drop the pages from `noCacheFiles`, update the stack's doc comment; `portfolio.stack.spec.ts` keeps its deployment counts.
4. **Docs.** spa-cdk-stack `README.md` (option section: no manual check needed any more; `servesFolderIndex` stays as the rule in TypeScript), `SpaProps.resolveFolderIndex` doc comment, the portfolio line in `CLAUDE.md`.
5. **Checks.** `npx nx format:write`, `npx nx affected -t lint,lint-templates,test,typecheck-specs,build`, a synth of the portfolio stack against `npx nx build portfolio` (learning L214). One commit `feat(spa-cdk-stack): …` for 1–4 (spec and plan included), as the steps only make sense together.
