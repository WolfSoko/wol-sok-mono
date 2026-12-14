# Plan: #3300 `published` boundary rule and the Firebase domain CDK lib's move

Spec: [`docs/specs/3300-…`](../specs/3300-arch-let-the-boundary-rules-enforce-that-published-libs-depend-on-nothing-in-the-workspace-and-give-shared-firebase-domain-cdk-a-place-that-matches-its-tag.md).
Branch `3300-published-boundary-rule` off `main`, one PR. Before each commit:
`npx nx format:write`, `npx nx affected -t lint,lint-templates`.

1. **Spec first: `tools/ci/published-boundaries.test.mjs`.**
   - Files: `tools/ci/published-boundaries.test.mjs` (new; uses `readJson`,
     `readProjects` from `workspace-projects.mjs`).
   - Cases: rule severity `error`; a `published` constraint exists and
     allows exactly `["published"]`; every project under `libs/public/`
     carries `published`, and every `published` project lives there; no
     override whose `files` reach `libs/public/**` sets its own
     `depConstraints` for the boundary rule.
   - Run `node --test tools/ci/published-boundaries.test.mjs`: red on the
     constraint case.
2. **The constraint.**
   - Files: `.oxlintrc.json` (`depConstraints` gets
     `{ "sourceTag": "published", "onlyDependOnLibsWithTags": ["published"] }`).
   - Tests: the new spec green; `npx nx run-many -t lint -p ws-loading-wave ws-thanos nx-aws-cdk-v2 spa-cdk-stack`
     green; by hand a temporary import of `@wolsok/utils-browser-storage`
     into `ws-loading-wave` and of `@wolsok/utils-version` into
     `spa-cdk-stack` fails lint (reverted); by hand removing the tag from one
     `libs/public` project / widening the constraint turns the spec red
     (reverted).
   - Commit: `feat(tools): let the boundary rules keep published packages off unpublished libs`
     (spec and constraint together).
3. **Move the CDK lib.**
   - `npx nx g @nx/workspace:move --projectName=shared-firebase-domain-cdk --destination=libs/infra/firebase-domain-cdk --newProjectName=infra-firebase-domain-cdk --importPath=@wolsok/infra-firebase-domain-cdk`
     (check flags with `--help` first), then by hand: `tsconfig.base.json`
     path, `project.json` (`sourceRoot`, `jestConfig`, `namedInputs` kept),
     `jest.config.ts` (`displayName`, `coverageDirectory`), `package.json`
     name, README (name, test command), both `main.ts` imports
     (`bacteria-game-remote-cdk`, `pacetrainer-cdk`).
   - Tests: `npx nx test infra-firebase-domain-cdk`, `npx nx lint infra-firebase-domain-cdk bacteria-game-remote-cdk pacetrainer-cdk`,
     typecheck/build or synth of both CDK apps where it runs without AWS;
     `npx nx test tools` (target inputs, script tsconfigs, release-affected).
   - Commit: `refactor(infra-firebase-domain-cdk): move the Firebase domain construct to libs/infra`.
4. **Architecture report.**
   - Files: `tools/architecture/generate-diagrams.mjs` (group
     `libs/infra (CDK)` for `libs/infra/`, before `other`),
     `docs/architecture/README.md` (regenerated, `npm run arch:diagrams`).
   - Tests: the regenerated report shows the `published` arrow and no "Layer
     tags too coarse"; `npx nx lint tools`.
   - Commit: `docs(tools): report libs/infra as its own group and regenerate the architecture report`.
5. **CLAUDE.md.**
   - Files: `CLAUDE.md` ("Project Layout": `libs/infra/`; "Dependency
     Constraints": `infra → infra-shared`, `infra-shared → infra-shared`,
     `published → published` with the spec's note on bundling and the new
     test's name).
   - Commit: `docs(tools): state the infra and published boundary rules in CLAUDE.md`.
6. **Checks, PR, review, test.** `npx nx run-many -t lint`, `npx nx test tools`,
   `npx nx affected -t lint,test,build,typecheck-specs`; push, open the PR
   (`Closes #3300`), fresh-subagent review, acceptance list in the PR body.
