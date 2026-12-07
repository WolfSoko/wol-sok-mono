# arch: `published` libs depend on nothing unpublished, and the Firebase domain CDK lib leaves `libs/shared` ([#3300](https://github.com/WolfSoko/wol-sok-mono/issues/3300))

## Goal

1. The boundary rules in `.oxlintrc.json` enforce what CLAUDE.md states for
   `libs/public`: a published package imports no workspace lib that does not
   reach npm consumers. Today the four packages (`ws-loading-wave`,
   `ws-thanos`, `nx-aws-cdk-v2`, `spa-cdk-stack`) are governed only by their
   second tag (`shared` or `infra-shared`), so an import of, say,
   `@wolsok/utils-browser-storage` into `ws-loading-wave` passes lint and the
   monorepo build (through the path alias) and ships a broken package.
2. A spec in `tools/ci/` keeps that rule in place and every `libs/public`
   project under it, so a fifth package cannot skip it.
3. The CDK construct lib now at `libs/shared/firebase-domain-cdk` (tag
   `infra-shared`, Node runtime, used by `bacteria-game-remote-cdk` and
   `pacetrainer-cdk`) moves to a folder whose layer matches its tag, so
   `libs/shared` holds browser-side libs only and the weekly report stops
   listing it under "Layer tags too coarse".
4. CLAUDE.md's "Dependency Constraints" names every layer the rules enforce,
   the `infra` → `infra-shared` chain and the `published` rule included.

## Non-goals

- No change to any build target of `libs/public/*` (the issue says so, and
  CLAUDE.md's Target Policy holds them back for consumer compat).
- No `bundled` tag and no build-output check in this PR (see Decisions and
  Open questions): no package needs a workspace lib today.
- No constraint for the `ui` tag: the issue names the gap but proposes
  nothing, and `ui` carries no layer meaning yet.
- No change to the CDK stacks' construct ids or the record's logical id
  (`FirebaseHostingRecord`): a new id would replace the DNS record.
- No other change to `tools/architecture/generate-diagrams.mjs` than what the
  new folder needs.

## Decisions

- **`{ "sourceTag": "published", "onlyDependOnLibsWithTags": ["published"] }`.**
  A project must satisfy the constraints of every tag it carries, so the
  `shared`/`infra-shared` tags still decide who may import a package, while
  `published` decides what it may import. One published package may use
  another (it then lists it in its `package.json`). The constraint changes no
  current edge: the only workspace imports under `libs/public` are
  `@wolsok/loading-wave/core` from inside `ws-loading-wave` itself, and the
  implicit edge on `oxlint-workspace-rules` is no import.
- **Bundling a workspace lib into a package stays possible, but not by tag
  alone, and not yet.** The owner's comment on the issue: a shared lib that
  is bundled inside the published package may be a dependency. ng-packagr
  (the Angular packages) and `@nx/js:tsc` (the CDK packages) both leave a
  path-alias import as an import in the tarball; neither inlines it. A
  `bundled` tag the rule allows would therefore let exactly the broken
  package through that this issue is about, until a package's build really
  inlines the lib, which means changing a build target this issue keeps out.
  So the rule allows `published` only, and CLAUDE.md records the way to
  bundling: the PR that first bundles a workspace lib into a package adds
  the `bundled` tag (`published → published, bundled`, `bundled → bundled`),
  the build change, and a check of the built package for unpublished
  `@wolsok/*` imports, together.
- **New spec `tools/ci/published-boundaries.test.mjs`** (run by
  `npx nx test tools`, like `feat-shared-bans.test.mjs`). It fails when
  - the boundary rule is no `error`,
  - the `published` constraint is missing or allows a tag other than
    `published`,
  - a project under `libs/public/` lacks the `published` tag, or a project
    with it lives outside `libs/public/`,
  - an override in `.oxlintrc.json` that reaches `libs/public/**` sets
    `depConstraints` of its own (an override replaces the rule's options for
    its files, so it would drop the `published` constraint there).
- **Move the lib to `libs/infra/firebase-domain-cdk` and name it after its
  folder: project `infra-firebase-domain-cdk`, alias
  `@wolsok/infra-firebase-domain-cdk`.** The workspace names a lib after its
  path (`shared-legal` is `libs/shared/legal`); keeping `shared-` in the name
  would leave the misleading layer the move removes. The rename costs
  nothing extra: the move already changes the `tsconfig.base.json` path, so
  both CDK apps are affected and redeploy once either way, and the two
  `main.ts` imports are the only users. Done with `nx g @nx/workspace:move`
  (then checked by hand: `tsconfig.base.json`, `jest.config.ts`,
  `project.json`, README).
- **`generate-diagrams.mjs` gets a group `libs/infra (CDK)`** for
  `libs/infra/`, so the lib does not land in "libs (other)". The layer check
  (`layerTagProblem`) needs no change: it looks at `libs/shared` and
  `libs/utils` only.
- **`docs/architecture/README.md` is regenerated** with
  `npm run arch:diagrams` in the same PR, so the committed report shows the
  new constraint and no "Layer tags too coarse" finding.

## Acceptance

1. An import of a non-`published` `@wolsok/*` lib into `libs/public/*/src`
   fails `nx lint` (checked by hand with a temporary import of
   `@wolsok/utils-browser-storage` into `ws-loading-wave` and of
   `@wolsok/utils-version` into `spa-cdk-stack`, both reverted).
2. `npx nx run-many -t lint` is green without new overrides.
3. `npx nx test tools` fails for a `libs/public` project without the
   `published` tag, and for a missing or widened `published` constraint
   (checked by hand by removing the tag / widening the constraint, reverted).
4. `npm run arch:diagrams` no longer reports "Layer tags too coarse".
5. `infra-firebase-domain-cdk`'s spec passes, and `bacteria-game-remote-cdk`
   and `pacetrainer-cdk` build (`synth` where it runs without AWS
   credentials, `build`/typecheck otherwise) with unchanged construct ids.
6. CLAUDE.md's "Dependency Constraints" lists `infra → infra-shared`,
   `infra-shared → infra-shared` and `published → published`, and "Project
   Layout" names `libs/infra/`.

## Open questions

None. Settled with the draft's approval (request 2471): `published →
published` only now; the `bundled` tag, the build change and a check of the
built package come together with the first PR that bundles a workspace lib.
