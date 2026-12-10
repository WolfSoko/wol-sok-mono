# Spec #3250: migrate rollapolla-analog and pacetrainer to Analog 3 (drops marked)

## Goal

`rollapolla-analog` and `pacetrainer` build and deploy on Analog 3, and their
SSR functions no longer depend on `marked`, so a `marked` bump (Renovate
#3157, marked 18) can no longer fail their deploys with `ERESOLVE`.

## Why the deploys break today

Both apps deploy their Nitro function (preset `firebase`) from
`dist/apps/<app>/analog/server`, whose `package.json` Nitro generates from
the packages the server bundle keeps external. On Analog 2.9.8 that list
holds `@analogjs/content` 2.9.8 (pulled in by `@analogjs/router`) and with it
`marked`, `marked-gfm-heading-id` and `marked-mangle` (measured on a build of
`main`, 2026-12-10). The `predeploy` installs it with
`--legacy-peer-deps=false` (kept by each app's `firebase-deploy.spec.ts`), so
`@analogjs/content` 2.9's peer `marked ^15.0.7` refuses any other `marked`.

`@analogjs/content` 3 renders markdown with `md4x` (an optional peer) and has
no `marked` peers any more. Neither app renders markdown or imports
`@analogjs/content`; it reaches them only through the router.

## Non-goals

- Nitro v3 (`nitro/vite`): opt-in in Analog 3; the apps stay on Nitro v2
  through `@analogjs/vite-plugin-nitro`, so the `firebase` preset, the
  function's runtime and the h3 v1 server routes stay as they are.
- Bumping `marked` to 18 (#3157): the root keeps no `marked` of its own after
  this change; `mermaid` and `firebase-tools` bring their own.
- Any other dependency upgrade, refactor or feature.

## Decisions

1. **Analog 3.1.0 for every `@analogjs/*` package**, pinned exactly like the
   rest of the root `package.json`: `@analogjs/router`,
   `@analogjs/vite-plugin-angular`, `@analogjs/vite-plugin-nitro` (root
   `dependencies`), `@analogjs/platform`, `@analogjs/vitest-angular` (root
   `devDependencies`). 3.1.0 is the newest stable release; 3.x requires
   Angular 20–22, Vitest 4–5 and Nx 21.2+, all met (Angular 22.3, Vitest 5.1,
   Nx 23.3).
2. **Drop `@analogjs/content` from the root.** No app or lib imports it; the
   router lists it as an optional peer. Measured on a prototype build with
   3.1.0: the function's `package.json` of both apps loses
   `@analogjs/content`, `marked`, `marked-gfm-heading-id`, `marked-mangle`,
   `front-matter`, `js-yaml`, `esprima`, `github-slugger` and the four
   `@angular/*` packages (now bundled into the server instead of installed);
   nothing is added.
3. **Drop `marked`, `marked-gfm-heading-id`, `marked-highlight`,
   `marked-mangle` and `prismjs` from the root.** They were there only as
   peers of `@analogjs/content`/`@analogjs/platform` 2.x; nothing in the
   workspace imports them (`mermaid` and `firebase-tools` carry their own
   `marked`). `@analogjs/platform` 3 still lists `marked ^18` and two plugins
   as peers for its content plugin, which neither app enables; the root
   `.npmrc` (`legacy-peer-deps=true`) leaves them uninstalled, and they never
   reach the function's `package.json`.
4. **Split the plugin chain as Analog 3 requires**: `analog()`,
   `angular({ inlineStylesExtension: 'scss' })` from
   `@analogjs/vite-plugin-angular` and `nitro({...})` from
   `@analogjs/vite-plugin-nitro`, with the `nitro` options moved unchanged
   (prerender of `/`, preset `firebase`, Node 22, gen 2, region
   `europe-central2`, 100 instances). Both configs carry the same Nitro
   block today; it moves into one shared helper in `tools/vite`
   (`firebase-ssr-nitro.mts`, project `tools-vite`, which the apps already
   import), so the function settings of both apps live in one place.
5. **Each app's `package.json` peers** follow the imports: `@analogjs/*` at
   3.1.0, plus `@analogjs/vite-plugin-angular` and
   `@analogjs/vite-plugin-nitro`, which the configs now import directly.
6. **The `firebase-deploy.spec.ts` comments** name the peer that still makes
   the strict install necessary after the change, or the general reason, not
   `@analogjs/content`'s `marked-highlight`.
7. **No new build-output guard in this PR.** The cause (content 2.x in the
   function) is gone, and a check of `dist/.../server/package.json` needs a
   build no unit spec has. A CI step that runs the deploy's strict install
   on the built server folder would catch the next peer conflict before a
   release; it is raised to the manager as a follow-up, not built here.
8. **pacetrainer's unknown paths keep answering 200** with the app shell, as
   on 2.9.8 (it has no not-found page); only rollapolla answers 404.

## Acceptance

1. `npx nx run-many -t build -p rollapolla-analog pacetrainer` succeeds on
   Analog 3.1.0.
2. The generated `dist/apps/<app>/analog/server/package.json` of both apps
   lists no `marked`, `marked-gfm-heading-id`, `marked-mangle`,
   `marked-highlight`, and no `@analogjs/content` below 3.
3. `npm --prefix dist/apps/<app>/analog/server install --omit dev
   --legacy-peer-deps=false` succeeds for both apps (the deploy's predeploy,
   run locally).
4. Both servers answer: `/` (prerendered) with 200 and the app's title,
   rollapolla's `/sitemap.xml` with 200 and XML listing its URLs, an unknown
   rollapolla page with 404 (served with
   `tools/perf/serve-firebase-function.mjs`).
5. `test`, `lint`, `lint-templates` and `typecheck-specs` of both apps, and
   the Vitest projects on `@analogjs/vitest-angular`
   (`shared-data-access`, `shared-analytics`), pass.
6. The e2e targets of both apps pass in CI.
7. The root `package.json` no longer lists `marked`, `marked-gfm-heading-id`,
   `marked-highlight`, `marked-mangle`, `prismjs` or `@analogjs/content`.

## Open questions

- None blocking. After merge, the release deploys both apps (the lockfile
  changes); the deploy legs are the real check of acceptance 3 in Cloud
  Build.
