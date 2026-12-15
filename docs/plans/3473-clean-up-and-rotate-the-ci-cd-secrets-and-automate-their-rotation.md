# Plan: clean up and rotate the CI/CD secrets

Spec: [docs/specs/3473-clean-up-and-rotate-the-ci-cd-secrets-and-automate-their-rotation.md](../specs/3473-clean-up-and-rotate-the-ci-cd-secrets-and-automate-their-rotation.md). Issue [#3473](https://github.com/WolfSoko/wol-sok-mono/issues/3473).

Delivered as steps of the same issue (`Part of #3473`), since each switch must be green on `main` before its old secret goes.

## PR 1: keyless foundations (no workflow change)

1. **Guard test.** `tools/ci/workflow-secrets.test.mjs`: lists every `secrets.<NAME>` in `.github/**`, fails on a name in `RETIRED` (empty for now) and on one missing from `KNOWN` (the inventory), so a new secret needs a line in the spec's table. Test first; commit `test(tools): ...`.
2. **AWS OIDC stack.** `apps/github-oidc-cdk` (tag `infra`, `tsconfig.cdk.json`, `deploy` inputs `production`, `^production`): `OpenIdConnectProvider` for `token.actions.githubusercontent.com` and role `wol-sok-mono-deploy` trusted for `repo:WolfSoko/wol-sok-mono:environment:aws-cdk`, allowed `sts:AssumeRole` on `arn:aws:iam::<account>:role/cdk-*`. Spec with `Template.fromStack` (trust condition, no wildcard subject). The key-based deploy ships it on merge. Commit `feat(github-oidc-cdk): ...`.
3. **Google WIF script.** `tools/ci/google-wif.ts` (project `tools`): idempotent `gcloud` calls for pool `github`, provider `wol-sok-mono` (condition on repository), service account `github-deploy` with Firebase roles in `bacteria-wars`, and `roles/iam.workloadIdentityUser` for the pool's principal on `github-deploy` and the Play service account; prints the `gcloud projects add-iam-policy-binding` lines for the three projects it cannot grant. Spec on the command builder (`node --test`). Run once from this session against `bacteria-wars`. Commit `feat(tools): ...`.
4. **Play deploy on ADC.** `deploy-android.ts`: replace the JWT flow by `GoogleAuth` (scope `androidpublisher`), keep `PLAY_SERVICE_ACCOUNT_JSON` as a fallback for one release so PR 1 changes no behaviour; add `google-auth-library` to `devDependencies` and to the Android `deploy` inputs (`deploy-inputs.test.mjs`). Spec with a fake `GoogleAuth`. Commit `refactor(bacteria-wars-android): ...`.

## PR 2: switch the workflows (needs the owner's grants from PR 1)

5. `deploy.yml`: `aws-actions/configure-aws-credentials` with `role-to-assume` (repo variable `AWS_DEPLOY_ROLE_ARN`), `google-github-actions/auth` with `workload_identity_provider` and `service_account` (repo variables), `id-token: write`; drop `AWS_*`, `FIREBASE_TOKEN` and `PLAY_SERVICE_ACCOUNT_JSON`. Move those names into `RETIRED`.
6. `ci-cd.yml`: Codecov `use_oidc: true`, `id-token: write` on that job; drop `CODECOV_TOKEN`.
7. `release.yml`: failure issue with `GITHUB_TOKEN` (`issues: write`).
8. Remove the fallback of task 4.
   Commit per workflow, `chore(github): ...`. If the session's push of `.github/workflows/**` is refused, the branch carries tasks 5 to 7 as a patch file for the owner.

## PR 3: health check

9. `secret-health.yml` (weekly + dispatch): for `SENTRY_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `PAT_TOKEN` and the YouTube refresh token, one authenticated read each through `tools/ci/secret-health.ts` (no value printed, `::add-mask::` first), one issue per invalid secret with its manual step. Spec with fake fetch. Commit `feat(tools): ...`.

## After each PR is green on main

- After PR 2's deploy is green on every leg: request the owner's confirmed deletion of the retired and unused secrets, then revoke the AWS access key, the Play service account key and the old Firebase CI token.
- Manual owner steps, filed on the work item one per token: Nx Cloud old tokens (incl. the read-only one of commit `4f00463d6`), `SENTRY_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `PAT_TOKEN`, YouTube client secret and refresh token, optional Android upload key, and the three cross-project `gcloud` grants.
