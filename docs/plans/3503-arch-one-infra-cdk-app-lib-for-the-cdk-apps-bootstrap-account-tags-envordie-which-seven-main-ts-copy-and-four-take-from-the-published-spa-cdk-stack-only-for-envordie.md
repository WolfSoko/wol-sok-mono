# Plan: one `infra-cdk-app` lib for the CDK apps' bootstrap

Spec: [`docs/specs/3503-…`](../specs/3503-arch-one-infra-cdk-app-lib-for-the-cdk-apps-bootstrap-account-tags-envordie-which-seven-main-ts-copy-and-four-take-from-the-published-spa-cdk-stack-only-for-envordie.md).

1. **Baseline synth.** Synth all seven apps' `main.ts` with `tsx`,
   `RELEASE_VERSION=0.0.0-test`, `CDK_OUTDIR` in the scratchpad and
   placeholder `dist/apps/<app>/index.html` for the SPA stacks. No commit.
2. **Create the lib, spec first.**
   - Files: `libs/infra/cdk-app/{project.json,package.json,README.md,jest.config.ts,tsconfig.json,tsconfig.lib.json,tsconfig.spec.json}`,
     `src/index.ts`, `src/lib/cdk-app.spec.ts` (red), `src/lib/cdk-app.ts` and
     `src/lib/env-or-die.ts` (green), alias in `tsconfig.base.json`.
   - Tests: `npx nx test infra-cdk-app`, `npx nx lint infra-cdk-app`, `npx nx typecheck-specs infra-cdk-app`.
   - Commit: `feat(infra-cdk-app): add the CDK apps' bootstrap lib`.
3. **Switch the seven apps.**
   - Files: seven `apps/*-cdk/src/main.ts`, `apps/portfolio-cdk/src/portfolio.stack.ts`.
   - Tests: affected `test`/`lint`, synth diff against step 1 (must be empty).
   - Commit: `refactor(portfolio-cdk): take the CDK bootstrap from infra-cdk-app` (all apps in one commit).
4. **Deprecate the published copy.** JSDoc `@deprecated` on `envOrDie` in
   `libs/public/spa-cdk-stack`. Commit `refactor(spa-cdk-stack): …`.
5. **Docs.** CLAUDE.md "Dependency Constraints", the lib's README; regenerate
   `docs/architecture` (`npm run arch:diagrams`). Commit `docs(infra-cdk-app): …`.
6. **Format and affected checks**: `npx nx format:write`,
   `npx nx affected -t lint,lint-templates,test,typecheck-specs`.
