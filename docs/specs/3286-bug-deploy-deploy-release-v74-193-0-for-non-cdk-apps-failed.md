# #3286 Deploy release v74.193.0 for non-cdk apps failed

## Goal

The `non-cdk` leg of every release since v74.192.1 (#3280, #3286, #3289,
#3290, #3291) fails on two tasks. Make `bacteria-wars-functions:deploy` pass
again and keep a dependency bot from breaking it the same way, and name the
cause of the `pacetrainer:deploy` failure, which is outside the repo.

## Findings

- `bacteria-wars-functions:deploy`: Renovate's Node update (#3279) raised
  `engines.node` in `apps/bacteria-wars-functions/package.json` from `22` to
  `26`. Firebase deploys the whole `bacteria` codebase on that runtime. The four
  `auth.user()` triggers (`onCreate`: `countAccount`; `onDelete`:
  `deletePlayerBoards`, `deletePlayerData`, `deletePlayerReplays`) are 1st-gen
  functions (2nd gen has neither trigger), and Google refuses them:
  `Runtime "nodejs26" is not supported on GCF Gen1`. Per Google's runtime
  table, `nodejs22` is the only Node runtime 1st gen offers (deprecated
  2027-04-30, decommissioned 2027-10-31); `nodejs24` and `nodejs26` (Preview)
  run on 2nd gen only. The 2nd-gen functions were updated to Node 26 Preview
  in those releases.
- `pacetrainer:deploy`: the deploy itself succeeds; `check-live-index.ts`
  then fails with `fetch failed`, because `pace-trainer.com` answers NXDOMAIN.
  The registry (RDAP) shows the domain on `client hold` since
  2026-11-28 08:14 UTC, registered with Amazon Registrar until 2027-11-27.
  On 2026-11-27 the same check passed. The app still serves on
  `pacetrainer-ef5b4.web.app`. The check does its job: the public site is
  down. Fixing it is the owner's action in Route 53 Domains, not code.

## Decisions

- Pin the functions' `engines.node` back to `22`, the only runtime every
  function of the codebase can run on. Not a per-function runtime: Firebase
  takes one runtime per codebase from `engines`, and Node 26 is Preview
  anyway, not meant for production.
- A spec in `package-json.spec.ts` keeps `engines.node` on a runtime 1st gen
  offers, with the reason, so the next bump fails in CI instead of the
  release.
- A Renovate package rule stops Renovate from updating the `node` engine of
  that `package.json`, so it opens no PR the spec would fail. The workspace's
  own Node (`.nvmrc`, `@types/node`) stays at 26: the bundle is built by
  esbuild and runs on whatever runtime deploys it.
- `check-live-index.ts` and pace-trainer.com stay as they are; the domain hold
  goes to the owner as a manual step.
- Moving the auth delete triggers off 1st gen before Node 22's deprecation is
  a topic of its own (follow-up to the manager), not this fix.

## Non-goals

- Changing the pacetrainer or rollapolla deploys.
- Migrating the 1st-gen auth triggers.

## Acceptance

1. `apps/bacteria-wars-functions/package.json` has `engines.node` `22`.
2. `npx nx test bacteria-wars-functions` has a spec that fails on any
   `engines.node` other than a 1st-gen runtime and passes with `22`.
3. `.github/renovate.json` holds a rule disabling Renovate's update of the
   `node` engine in `apps/bacteria-wars-functions/package.json`, and it is
   valid JSON for the Renovate schema.
4. The next release's `bacteria-wars-functions:deploy` succeeds, its log
   showing `Node.js 22` for every function.

## Follow-up: move to pacetrainer.wolsok.de

The owner chose to move Pacetrainer off the held domain instead of lifting the
hold. A second PR of this issue adds `pacetrainer-cdk` (the Route 53 CNAME
`pacetrainer.wolsok.de` -> `pacetrainer-ef5b4.web.app`, as for the game) and
moves the canonical, Open Graph, sitemap, robots, live check, portfolio and
README URLs to `https://pacetrainer.wolsok.de/`. The custom domain is added to
the Hosting site in the Firebase console by hand; until its certificate is
live, the live check of `pacetrainer:deploy` keeps failing.

## Open questions

- None for the code.
