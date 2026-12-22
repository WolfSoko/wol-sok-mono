# Spec: one `infra-cdk-app` lib for the CDK apps' bootstrap

Issue: [#3503](https://github.com/WolfSoko/wol-sok-mono/issues/3503)

## Goal

The seven CDK apps (`angular-examples-cdk`, `bacteria-game-remote-cdk`,
`fourier-analysis-remote-cdk`, `github-oidc-cdk`, `pacetrainer-cdk`,
`portfolio-cdk`, `shader-examples-remote-cdk`) take their bootstrap from one
lib, `libs/infra/cdk-app` (`@wolsok/infra-cdk-app`, tag `infra-shared`):
which AWS account and region a stack lands in, the `App` with its `app` and
`version` tags, and `envOrDie`. No app imports `envOrDie` from the published
`@wolsok/spa-cdk-stack` any more, so only the three SPA stacks
(`angular-examples-cdk`, `fourier-analysis-remote-cdk`,
`shader-examples-remote-cdk`) and `portfolio-cdk` (whose `portfolio.stack.ts`
builds a `SpaStack`) depend on it.

## Non-goals

- No resource, construct id or stack name changes (the `BacteriaGame` stack's
  CNAME id must stay). The synthesized templates stay as they are.
- No removal of `envOrDie` from `@wolsok/spa-cdk-stack`: it is published API.
  It only gets a `@deprecated` note pointing to its own job (a JSDoc change,
  committed as `refactor`, so no version bump and no npm release).
- No change to the deploy workflow or the AWS account used elsewhere
  (`.github/`, Terraform).

## Decisions

- **Lib `infra-cdk-app` at `libs/infra/cdk-app`.** The issue's name; it sits
  beside `infra-firebase-domain-cdk` with the same layout (Jest via
  `@nx/jest/plugin`, `tsconfig.cdk.json`, `namedInputs` with `cdkTsconfig`,
  private `package.json` with `aws-cdk-lib` as peer).
- **API:**
  - `envOrDie(key)`: the same 8 lines as the published copy (exit 1 with a
    message when the variable is missing or empty). The published lib cannot
    import an unpublished one (`published` tag), so the copy stays there for
    its npm consumers; the workspace uses only this one.
  - `WOLSOK_AWS_ACCOUNT = '088632064895'`, `EU_CENTRAL_1`, `US_EAST_1`.
  - `wolsokEnv(region): Environment` → `{ account: WOLSOK_AWS_ACCOUNT, region }`,
    so a stack writes `env: wolsokEnv(EU_CENTRAL_1)` and the account id is in
    one place (`portfolio.stack.ts` included).
  - `createCdkApp(name): App`: creates the `App` and adds the tags
    `app=<name>` and `version=<RELEASE_VERSION>` (read with `envOrDie`).
    `Tags.of` is an aspect applied at synth, so adding the tags before the
    stacks instead of after gives the same templates. A missing
    `RELEASE_VERSION` still exits 1, now before the stacks are built.
- **No `utils-version` edge.** The tag value stays `RELEASE_VERSION` from the
  deploy executor, as today; reading `version.json` would change what the
  tag holds in a dry run.

## Acceptance

1. No file under `apps/*-cdk/src/` imports `envOrDie` from
   `@wolsok/spa-cdk-stack`; `npx nx graph` shows `spa-cdk-stack` only under
   `angular-examples-cdk`, `fourier-analysis-remote-cdk`,
   `shader-examples-remote-cdk` and `portfolio-cdk`.
2. `088632064895` appears once in the CDK sources (`apps/*-cdk`, `libs/infra`).
3. Each of the seven apps synthesizes the same templates as before (diff of
   `cdk.out/*.template.json` before and after empty).
4. `npx nx test infra-cdk-app` passes: `wolsokEnv`, the two tags on a
   taggable resource, `envOrDie` exiting on a missing variable.
5. CLAUDE.md "Dependency Constraints" names `libs/infra/cdk-app` among
   `infra-shared`.
6. Lint, template lint and the affected tests are green.

## Open questions

None.
