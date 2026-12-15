# Clean up and rotate the CI/CD secrets, and automate their rotation

Issue: [#3473](https://github.com/WolfSoko/wol-sok-mono/issues/3473). Follows [#3468](https://github.com/WolfSoko/wol-sok-mono/pull/3468) (CI hardening after the Nx Cloud incident of 2026-12-14).

## Goal

Every GitHub Actions secret of this repo, at repository and at environment level (`nx-protected`, `aws-cdk`), is either deleted as unused, replaced by keyless OIDC, or rotated. What stays as a long-lived secret is the minimum a service allows, and each one has its rotation written down; the rest no longer exist to leak.

## Non-goals

- Secrets of other repos.
- Changing what the workflows deploy, or when.
- Rotating the Nx Cloud tokens: the owner renewed `NX_CLOUD_ACCESS_TOKEN` already (#3468). Only revoking the old ones remains, as a manual step.

## Inventory

Names only, never values. "Used by" is every reference in `.github/workflows/**`, `.github/actions/**` and the scripts they run; `git grep 'secrets\.'` finds no other name, and no tool or app script reads a secret that is not passed by these.

| Secret                                                                                              | Used by                                                                                                                                                     | Service                                                | Verdict                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NX_CLOUD_ACCESS_TOKEN` (repo, read-only; `nx-protected`, read-write)                               | `ci-cd.yml`, `release.yml`, `deploy.yml`                                                                                                                    | Nx Cloud                                               | keep, renewed by the owner; revoke the old tokens (manual)                                                                                                         |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`                                                        | `deploy.yml` (CDK leg, every Nx deploy of `*-cdk`)                                                                                                          | AWS IAM user key                                       | **replace by GitHub OIDC** (IAM role), then delete both                                                                                                            |
| `FIREBASE_TOKEN`                                                                                    | `deploy.yml` (Firebase CLI in the `non-cdk` leg: Hosting, rules, functions of 4 projects)                                                                   | Firebase CLI `login:ci` token (deprecated by Firebase) | **replace by Workload Identity Federation**, then delete                                                                                                           |
| `PLAY_SERVICE_ACCOUNT_JSON`                                                                         | `deploy.yml` → `tools/bacteria-game/deploy-android.ts` (Play Developer API, JWT flow)                                                                       | Google Cloud service account key                       | **replace by Workload Identity Federation** (same service account, no key), then delete; delete the key in Google Cloud                                            |
| `CODECOV_TOKEN`                                                                                     | `ci-cd.yml` (`codecov/codecov-action`)                                                                                                                      | Codecov                                                | **replace by Codecov OIDC** (`use_oidc: true`, public repo), then delete                                                                                           |
| `SENTRY_AUTH_TOKEN`                                                                                 | `release.yml` → `.github/actions/create-release` (Sentry releases)                                                                                          | Sentry org auth token                                  | keep; rotate by hand (Sentry has no keyless CI auth)                                                                                                               |
| `CLAUDE_CODE_OAUTH_TOKEN`                                                                           | `claude.yml`, `claude-code-review.yml`                                                                                                                      | Claude (`claude setup-token`, one year)                | keep; rotate by hand                                                                                                                                               |
| `PAT_TOKEN`                                                                                         | `release.yml` (checkout that pushes the version commit and tags, failure issue), `deploy.yml` (checkout, `GITHUB_TOKEN` for release assets and deploy tags) | GitHub personal access token                           | keep for pushes that must trigger workflows; narrow to a fine-grained, repo-only PAT with an expiry; the failure issue moves to the job's `GITHUB_TOKEN`           |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | `android.yml` (signed manual builds), `deploy.yml` (Android leg)                                                                                            | Play upload key                                        | keep; rotate only through Play's upload key reset (manual, takes Google about two days)                                                                            |
| `YOUTUBE_OAUTH_CLIENT_ID`, `YOUTUBE_OAUTH_CLIENT_SECRET`, `YOUTUBE_OAUTH_REFRESH_TOKEN`             | `deploy.yml` → `tools/youtube/youtube.ts` (trailer upload)                                                                                                  | Google OAuth client + the channel owner's consent      | keep (YouTube uploads need a user's consent; a service account owns no channel); rotate the client secret and re-consent by hand (`tools/youtube/youtube-auth.ts`) |

### Unused

No name above is unused: each is read by a workflow that still runs. The repository and environment secret lists may hold names that no workflow references (left over from removed workflows). This session cannot read those lists (the session's GitHub proxy refuses `actions/secrets` and `environments`), so the owner supplies the names; every name not in the table above is unused and goes onto the deletion list, which the owner confirms before anything is deleted. After the OIDC switch is green on `main`, the replaced secrets join that list: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `FIREBASE_TOKEN`, `PLAY_SERVICE_ACCOUNT_JSON`, `CODECOV_TOKEN`.

## Exposure in the Nx Cloud incident of 2026-12-14

Which secrets must be rotated (or retired) now, and which only on their normal schedule. Nx Cloud reported that the attacker read, on its workers, the Nx Cloud workspace token, the CI run definition and a short-lived GitHub token (expired). The workers' launch template (`.nx/workflows/workers.yml`) passes them no GitHub secret, so nothing else was read there.

The second path is the cache: with the read-write Nx Cloud token the attacker could write cache entries, and every deploy job restores cached build outputs and then runs code from them. Firebase's `predeploy` runs `npm install` in the built functions folders (`firebase.bacteria-game-remote.json`, `firebase.pacetrainer.json`, `firebase.rollapolla-analog.json`), whose `package.json` comes from the cache; lifecycle scripts there run with the deploy job's whole environment. Every leg of `deploy.yml` holds `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `FIREBASE_TOKEN` and `PAT_TOKEN` at workflow level; the Android leg also holds the Android, Play and YouTube secrets. Deploys of all four legs ran on 2026-12-14 at 09:50, 10:25, 11:03, 12:11, 12:48 and 13:54 UTC, on the old read-write token, and cache entries written then stay restorable after the token's replacement.

| Priority                                  | Secrets                                                                                   | Why                                                                                                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Done                                      | `NX_CLOUD_ACCESS_TOKEN`                                                                   | Read by the attacker; replaced in #3468. The old token and the read-only one from commit `4f00463d6` still need revoking in Nx Cloud.                  |
| Rotate now (or retire through OIDC first) | `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, `FIREBASE_TOKEN`, `PAT_TOKEN`                | In the environment of every deploy leg that ran on the incident day after restoring cached outputs.                                                    |
| Rotate now                                | `PLAY_SERVICE_ACCOUNT_JSON`, `YOUTUBE_OAUTH_CLIENT_SECRET`, `YOUTUBE_OAUTH_REFRESH_TOKEN` | In the Android leg on the same runs. Lower risk (the Android deploy runs its scripts from source through tsx), but cheap to replace.                   |
| Rotate on suspicion only                  | `ANDROID_KEYSTORE_*`, `ANDROID_KEY_*`                                                     | Same leg, but a reset costs about two days without Android releases, and the upload key alone cannot replace the app's signing key (Play app signing). |
| Normal schedule                           | `SENTRY_AUTH_TOKEN`, `CODECOV_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`                           | Only in `release.yml`'s Sentry step, `ci-cd.yml`'s Codecov step and the Claude workflows; none of them runs code from the Nx cache in the same step.   |

The Play service account has one user key (created 2026-10-22). Neither GitHub's logs (checked in #3468) nor Google's audit log of `bacteria-wars` show use outside the owner and CI; Play API calls do not reach the project's audit log, so this does not rule out use.

## Decisions

1. **Keyless before rotation.** A rotated key still leaks; OIDC leaves nothing to leak and nothing to rotate. Five secrets go keyless; rotating them now would be work thrown away a step later.
2. **AWS: one IAM role, created by CDK in this repo.** A new stack in `libs/infra` style (`github-oidc-cdk`, tag `infra`) creates the GitHub OIDC provider and a role trusted only for `repo:WolfSoko/wol-sok-mono:environment:aws-cdk`, with the rights the CDK deploys need (assume the CDK bootstrap roles `cdk-*`). The existing key-based deploy ships it once; then `deploy.yml` takes `aws-actions/configure-aws-credentials` with `role-to-assume`. Code over console, so the trust stays reviewable.
3. **Google: one Workload Identity pool in `bacteria-wars`.** Pool `github`, provider `wol-sok-mono` with attribute condition `assertion.repository == 'WolfSoko/wol-sok-mono'` and, for deploys, the `aws-cdk` environment. Two service accounts: `github-deploy` (Firebase deploys of all four projects: `bacteria-wars`, `pacetrainer-ef5b4`, `rollapolla-v1`, `angularexamples-b69f4`) and the existing Play service account (impersonated through the pool; Play Console links it by e-mail, so nothing changes there). `google-github-actions/auth` writes the credentials file; the Firebase CLI and `deploy-android.ts` read Application Default Credentials. Created by a script under `tools/` (`gcloud`), idempotent, so it is reviewable and rerunnable.
4. **The Play deploy takes ADC.** `deploy-android.ts` drops its own JWT signing for `google-auth-library`'s `GoogleAuth` (already a transitive dependency of `firebase-tools`; it becomes a direct dev dependency at the workspace's version), which works with the external-account file the auth action writes and still with a key file locally.
5. **Codecov by OIDC.** The repo is public; `codecov-action` v7 takes `use_oidc: true` with `id-token: write` on that job.
6. **Automated rotation is limited to what remains, and is a check, not a generator.** The four long-lived secrets left (`SENTRY_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `PAT_TOKEN`, the YouTube refresh token) cannot be issued by an API with a token CI may hold, and the Android upload key needs Google. A scheduled workflow (`secret-health.yml`, weekly) checks each one is still valid (an authenticated read per service, nothing written, no value printed) and opens one issue naming the expired or revoked secret and its manual step. Writing GitHub secrets from CI would need a token with `secrets: write`, itself a long-lived secret: no gain.
7. **PAT narrowed, not removed.** Pushes by the job's `GITHUB_TOKEN` trigger no workflow, and the version commit and the deploy tags must; a GitHub App would trade the PAT for an app private key of the same lifetime. A fine-grained PAT on this repo only (contents and issues write, one year expiry) cuts the blast radius; the failure issue in `release.yml` uses `GITHUB_TOKEN` with `issues: write`.

## Limits of this session

- It cannot list, set or delete GitHub secrets (proxy refuses the API), so every secret write is a manual owner step, named exactly.
- Its AWS credentials are not valid; the AWS side ships through the existing deploy (decision 2).
- Its Google account is editor on `bacteria-wars` only: it can create the pool and service account there, but the grants on the other three Firebase projects are an owner step (one `gcloud` command each, in the plan).
- The session's GitHub token may not push `.github/workflows/**` changes; if the push is refused, the workflow commit goes to the owner as a patch on the branch.

## Acceptance

1. The inventory above holds every secret name the owner listed, each with a verdict.
2. Unused secrets are deleted after the owner confirmed the list.
3. `deploy.yml` authenticates to AWS by OIDC and to Google by Workload Identity Federation; `ci-cd.yml` uploads coverage by OIDC; none of the five replaced secrets is referenced anywhere (`tools/ci/workflow-secrets.test.mjs` fails on a reference to them).
4. CI/CD on `main` (ci-cd, release, deploy with every leg, android) is green after the switch, and then the five replaced secrets are deleted and their keys revoked (AWS access key, Play service account key, `firebase logout` of the CI token).
5. `secret-health.yml` runs weekly and on dispatch and opens an issue for an invalid secret.
6. Every remaining manual step is listed with exact console steps: revoke the old Nx Cloud tokens (incl. the read-only one from commit `4f00463d6`), rotate `SENTRY_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `PAT_TOKEN`, the YouTube client secret and refresh token, and (optional) the Android upload key.

## Open questions

- Which secret names exist at repository and environment level beyond the table? (The owner lists them; the session cannot.)
- Rotate the Android upload key now (Play upload key reset, about two days of no Android release) or only on suspicion of a leak? Recommended: only on suspicion; it never left the `aws-cdk` environment and `android.yml`'s dispatch step.
