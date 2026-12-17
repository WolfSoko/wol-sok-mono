# Plan: clean up and rotate the CI/CD secrets

Spec: [docs/specs/3473-clean-up-and-rotate-the-ci-cd-secrets-and-automate-their-rotation.md](../specs/3473-clean-up-and-rotate-the-ci-cd-secrets-and-automate-their-rotation.md). Issue [#3473](https://github.com/WolfSoko/wol-sok-mono/issues/3473).

Delivered as steps of the same issue (`Part of #3473`), since each switch must be green on `main` before its old secret goes.

**Progress (2026-12-16).** The AWS and Firebase parts were built from the owner's local session, which can set GitHub secrets, sign in to AWS and grant in all four Google projects, and pushed straight to `main` with the owner's consent, ahead of the PR split below: tasks 2 and 3 are done, task 5 is done for AWS and Firebase (Play still open). Tasks 1, 4, 6 to 9 are open.

## PR 1: keyless foundations (no workflow change)

1. **Guard test.** `tools/ci/workflow-secrets.test.mjs`: lists every `secrets.<NAME>` in `.github/**`, fails on a name in `RETIRED` (empty for now) and on one missing from `KNOWN` (the inventory), so a new secret needs a line in the spec's table. Test first; commit `test(tools): ...`.
2. **Done (#3476): AWS OIDC stack.** `apps/github-oidc-cdk` (tag `infra`, `tsconfig.cdk.json`, `deploy` inputs `production`, `^production`): `OpenIdConnectProvider` for `token.actions.githubusercontent.com` and role `wol-sok-mono-deploy` trusted for `repo:WolfSoko/wol-sok-mono:environment:aws-cdk`, allowed `sts:AssumeRole` on `arn:aws:iam::<account>:role/cdk-*`. Spec with `Template.fromStack` (trust condition, no wildcard subject). The key-based deploy ships it on merge. Commit `feat(github-oidc-cdk): ...`.
   As built: `OidcProviderNative`, `sts:AssumeRole` and `sts:TagSession` on `cdk-hnb659fds-*`; deployed from the owner's session instead of by the old key, which may have leaked through the cache. CloudTrail since 2026-12-10 shows only the CDK deploys' own calls of the old key.
3. **Done: Google WIF script.** `tools/ci/google-wif.ts` (project `tools`): idempotent `gcloud` calls for pool `github`, provider `wol-sok-mono` (condition on repository), service account `github-deploy` with Firebase roles in `bacteria-wars`, and `roles/iam.workloadIdentityUser` for the pool's principal on `github-deploy` and the Play service account; prints the `gcloud projects add-iam-policy-binding` lines for the three projects it cannot grant. Spec on the command builder (`node --test`). Run once from this session against `bacteria-wars`. Commit `feat(tools): ...`.
   As built: `tools/ci/google-deploy-identity.mjs` with `google-deploy-identity.test.mjs` (plain `.mjs` like the other `tools/ci` scripts; `--dry-run` prints the calls). The condition takes the repository id, not its name. The owner is owner of all four projects, so it grants in all of them itself and prints nothing for later. The first deploy on it added `serviceusage.serviceUsageConsumer` (the CLI's API check) and `iam.serviceAccountUser` on the App Engine default service account of each functions project (the CLI checks it besides the compute one). The Play service account's binding is still to add (task 4).
4. **Play deploy on ADC.** `deploy-android.ts`: replace the JWT flow by `GoogleAuth` (scope `androidpublisher`), keep `PLAY_SERVICE_ACCOUNT_JSON` as a fallback for one release so PR 1 changes no behaviour; add `google-auth-library` to `devDependencies` and to the Android `deploy` inputs (`deploy-inputs.test.mjs`). Spec with a fake `GoogleAuth`. Commit `refactor(bacteria-wars-android): ...`.

## PR 2: switch the workflows (needs the owner's grants from PR 1)

5. **Done for AWS and Firebase, Play open.** `deploy.yml`: `aws-actions/configure-aws-credentials` with `role-to-assume` (as built: the ARN inline, CDK leg only), `google-github-actions/auth` with `workload_identity_provider` and `service_account` (as built: inline, non-cdk leg only; both actions pinned to a commit), `id-token: write` (already set); drop `AWS_*`, `FIREBASE_TOKEN` and `PLAY_SERVICE_ACCOUNT_JSON`. Move those names into `RETIRED`.
6. **Done differently:** Codecov removed altogether (owner no longer uses it), `CODECOV_TOKEN` deleted.
7. `release.yml`: failure issue with `GITHUB_TOKEN` (`issues: write`).
8. Remove the fallback of task 4.
   Commit per workflow, `chore(github): ...`. If the session's push of `.github/workflows/**` is refused, the branch carries tasks 5 to 7 as a patch file for the owner.

## PR 3: health check

9. `secret-health.yml` (weekly + dispatch): for `SENTRY_AUTH_TOKEN` and the three `YOUTUBE_*` secrets, one authenticated request each through `tools/ci/secret-health.mjs` (no value or answer printed), one issue labelled `secret-health` naming each refused secret with its manual step, closed once all pass. `CLAUDE_CODE_OAUTH_TOKEN` is left out (spec, decision 6). Spec `tools/ci/secret-health.test.mjs` with a fake fetch and the workflow's shape. Commit `feat(tools): ...`.

## Done by hand

- AWS: deleted the CI key, the IAM user `cdkRunner` (and its console password), the group `cdk-runner` (AdministratorAccess), the unused keys of `cdkRunner` and `awsTool`, and the `aws-cdk` environment's `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.
- Firebase: a dispatch of `deploy.yml` for `angular-examples`, `bacteria-game-remote`, `bacteria-wars-functions`, `pacetrainer` and `rollapolla-analog` with `skip-cache` tests the new identity and replaces their output deployed from the cache on 2026-12-14. Once it is green: delete `FIREBASE_TOKEN`; the owner runs `firebase logout --token <token>`.

## Still open beyond the tasks

- Done (2026-12-17, run 50053419787): redeploy the CDK stacks with `skip-cache` (their S3 content also came from the cache on 2026-12-14).
- Not done: deploys keep reading the remote cache (owner's decision, 2026-12-17).
- Optional for the AWS account: a CloudTrail trail (none exists, so S3 data events are not recorded), and an admin user for daily work instead of the root user.

## After each PR is green on main

- After PR 2's deploy is green on every leg: request the owner's confirmed deletion of the retired and unused secrets, then revoke the AWS access key, the Play service account key and the old Firebase CI token (revoked by the owner on 2026-12-16).
- Manual owner steps, filed on the work item one per token (`SENTRY_AUTH_TOKEN` and `CLAUDE_CODE_OAUTH_TOKEN` rotated by the owner on 2026-12-16): delete the `PAT_TOKEN` secret and revoke the PAT in GitHub (if not yet done), YouTube client secret and refresh token, optional Android upload key, and the three cross-project `gcloud` grants. (The old Nx Cloud tokens, the read-only one of commit `4f00463d6` included, were deleted by the owner on 2026-12-16.)
