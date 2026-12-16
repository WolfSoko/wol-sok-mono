# Plan #3417: shared page tags

Spec: `docs/specs/3417-shared-page-tags.md`. One PR per step, each
"Part of #3417" but the last, which closes it. Each PR: test first,
`npx nx format:write`, `npx nx affected -t lint,lint-templates,typecheck-specs,test,build`,
fresh-subagent review posted on the PR, acceptance list in the description,
server-rendered (or rendered) head of the app checked, merge request; after
its deploy, the issue goes back to `status:create-spec` for the next step.

## Step 1: the lib and portfolio

1. **Spec and plan** — the two docs. Commit
   `docs(shared-page-tags): spec and plan for one page tags lib (#3417)`.
2. **The lib** — `libs/shared/page-tags` modelled on `libs/shared/legal`
   (`project.json` tag `shared`, Jest config, tsconfigs, README), path alias
   in `tsconfig.base.json`. Test first, `page-tags.spec.ts`: each field's
   tags, untouched fields, `noindex` removes canonical and `og:url`, canonical
   created once and reused, restore of present and absent tags, `usePageTags`
   with a static value and with a signal-driven function, restoring the first
   values on destroy. Then `page-tags.ts`. Run `npx nx test shared-page-tags`,
   `npx nx lint shared-page-tags`, `npx nx typecheck-specs shared-page-tags`.
   Commit `feat(shared-page-tags): one service for title, description, canonical, robots and Open Graph tags`.
3. **portfolio** — `SeoService` through `PageTags`; new
   `seo.service.spec.ts` for a page and the not-found page. Run
   `npx nx test portfolio`, build, and check the prerendered HTML of `/`,
   `/career` and `404/index.html`. Commit
   `refactor(portfolio): set the page tags through shared-page-tags`.
4. **Docs** — CLAUDE.md's SEO section names the lib for portfolio. Commit
   with step 3.

## Step 2: angular-examples

`SeoService` through `PageTags`, its `twitter:title`/`twitter:description`
dropped (X falls back to `og:*`); skip
`@wolsok/shared-page-tags` in `tools/federation/workspace-federation.js`
(the shell is its only federated consumer). `seo.service.spec.ts` keeps its
route and sitemap checks. Check the rendered head of a page. Commit
`refactor(angular-examples): set the page tags through shared-page-tags`.

## Step 3: rollapolla-analog

`site-tags.ts` through `PageTags`; its noindex pages (not found, admin, my
polls) expect no canonical and no `og:url`. Build and render `/` and
`/polls` through `tools/perf/serve-firebase-function.mjs`. Commit
`refactor(rollapolla-analog): set the page tags through shared-page-tags`.

## Step 4: bacteria-game-remote

`legal-page.ts` through `usePageTags`. Check the rendered head of
`/privacy`. Commit
`refactor(bacteria-game-remote): set the legal pages' tags through shared-page-tags`.

## Step 5: feat-lazy-bacteria-game

The watch page through `usePageTags`, without canonical; its spec expects
none; CLAUDE.md's watch page line loses the canonical. Check that `'canonical'`
is created only in the lib, and `npx nx graph` for the five consumers.
Commit `refactor(feat-lazy-bacteria-game): set the watch page's tags through shared-page-tags`.
PR `Closes #3417`.
