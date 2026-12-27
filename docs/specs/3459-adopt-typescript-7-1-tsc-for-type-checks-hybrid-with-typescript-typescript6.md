# Spec #3459: type checks on the TypeScript 7.1 `tsc`

Issue: [#3459](https://github.com/WolfSoko/wol-sok-mono/issues/3459). Builds on the findings of #3457 (`docs/reports/3457-typescript-7-1-beta.md`).

## Goal

Every target that runs `tsc` (`typecheck`, `typecheck-specs`, `typecheck-tools`) runs TypeScript 7.1.2, while everything that loads the compiler API (Angular, Nx, ts-jest, Analog, the oxlint boundary plugin, our own specs) stays on TypeScript 6.0.

The start condition holds: `typescript@7.1.2` is npm's `latest` since 2026-12-17.

## Non-goals

- Angular's compiler, Nx's project graph, ts-jest or lint on TypeScript 7.
- Moving our specs that use the compiler API to the 7.x API.
- Changes to the blog article about the beta, which describes that experiment.

## Decisions

### D1: the second package is `@typescript/native`, not `typescript7`

```json
"typescript": "npm:@typescript/typescript6@6.0.2",
"@typescript/native": "npm:typescript@7.1.2"
```

- **The name decides which `tsc` runs.** `@typescript/typescript6` brings `@typescript/old` (`typescript@6.0.3`) along, and both that and TypeScript 7 declare a `tsc` bin. npm links bins in path order and the first package wins. With `typescript7`, `node_modules/.bin/tsc` was TypeScript 6.0.3; with `@typescript/native` it is 7.1.2, after a clean `npm ci` too.
- That order holds for a clean install. An `npm install` over an existing `node_modules` that changes only `@typescript/old` linked the `tsc` of 6.0, or none, in a small reproduction. The Nx Cloud workers install that way, so `workers.yml` runs `npm rebuild @typescript/native` afterwards.
- It is the name in [Nx's TypeScript 7 guide](https://nx.dev/docs/kb/typescript-7).
- `@nx/js/typescript` finds root aliases of `npm:typescript@…` by itself and adds them to the inputs of `typecheck`, so a TypeScript 7 bump is never answered from the cache.

### D2: the commands keep the bare `tsc`

`typecheck` is inferred by `@nx/js/typescript` since Nx 24 (the ticket still names `@nx/vite`). Its `compiler` option only takes `tsc`, `tsgo` or `tsrs`, so a path to the TypeScript 7 binary cannot be set there. `typecheck-specs` and `typecheck-tools` stay on the bare `tsc` as well: one rule for all three.

### D3: a test keeps the binary

`tools/ci/typescript-hybrid.test.mjs` fails when `node_modules/.bin/tsc` is not the installed `@typescript/native`, when that is not TypeScript 7, or when `require('typescript')` is not a 6.0 with the compiler API. Without it a rename or a new transitive package would move the type checks back to TypeScript 6 unnoticed: they would still pass, only slower. `package.json` and the lockfile are inputs of `tools:test` already; the test also runs as an uncached CI step, since what npm linked is no input.

### D4: two code changes for TypeScript 7

- `mnist-data.service.ts`: `img.crossOrigin = 'anonymous'`, which is what `''` means in HTML.
- `libs/fib-wasm/tsconfig.json`: `skipLibCheck: true`. TypeScript 7 rejects a declaration in AssemblyScript's own `std/assembly/index.d.ts` (`TS2316`). The lib's source is still checked. The report did not see this one, since the lib had no `typecheck` before Nx 24.

### D5: editors take TypeScript 6 from `@typescript/old`

`@typescript/typescript6` ships no `tsserver.js`, so the `typescript.tsdk` in `docs/GETTING_STARTED.md` becomes `node_modules/@typescript/old/lib`. The Angular language service needs the 6.0 server.

## Measured (4 cores, `--parallel=4 --skip-nx-cache`, single runs)

| Target            | Projects | TS 6.0.3 | TS 7.1.2 |
| ----------------- | -------: | -------: | -------: |
| `typecheck-specs` |       74 |   62.3 s |   14.6 s |
| `typecheck`       |       20 |   19.7 s |    6.3 s |
| `typecheck-tools` |        1 |    5.3 s |    2.2 s |

## Acceptance

1. `package.json` holds both aliases of D1; `require('typescript').version` is 6.0.x.
2. `typecheck-specs`, `typecheck-tools` and `typecheck` run TypeScript 7.1.2, kept by the test of D3.
3. `mnist-data.service.ts` sets `'anonymous'`.
4. `nx run-many -t build,typecheck,typecheck-specs,typecheck-tools,test` is green, and the PR names the times before and after.

## Risks

- **The release deploys every app**, since the root `package.json` and the lockfile change. Expected for every such update.
- **Two TypeScript versions can disagree.** Code that passes the type check on 7.1 is still compiled by Angular on 6.0, so an API only one of them types fails in one of the two; CI runs both.
- **Renovate** matches the package behind an alias, so the shared preset's rule that holds `typescript` back would stop updates of `@typescript/native` and no longer hold the 6.0 API, whose 6.1 Angular refuses. Two rules in `.github/renovate.json` match the alias names instead.
- **Two nested copies of TypeScript 6.0.3** stay in the lockfile, for `@nx/eslint` and `@schematics/angular`, whose ranges `@typescript/typescript6@6.0.2` does not satisfy. Same compiler, only install size.

## Open questions

None.
