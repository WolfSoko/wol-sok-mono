# Design: a self-hosted Octo STS token service in `wol-sok-infra`

Date: 2026-12-16. Follows [#3473](https://github.com/WolfSoko/wol-sok-mono/issues/3473) (CI secrets after the Nx Cloud incident).

## Intent

Any GitHub Actions workflow in any of the owner's repositories should be able to get a short-lived GitHub token, scoped to exactly what that workflow may do, without any stored secret: the workflow presents its GitHub OIDC token, a token service checks it against a trust policy and returns a GitHub App installation token. wol-sok-mono is the first user (its release push, today done with the `wol-sok-mono-release` app whose key sits in KMS of `bacteria-wars`); the owner's other repositories follow later.

Why this rather than what exists: the current release setup gives the job a Google token that can sign arbitrary JWTs with the app key for an hour, and every new repository would need its own app, key, service account and bindings. A token service keeps the signing ability on the server and serves every repository through one app.

## Goals

- Two GitHub Apps (owner's account, private) whose keys live only in Cloud KMS of a new project `wol-sok-infra`: `wol-sok-sts` for ordinary tokens and `wol-sok-release` only for pushes past a branch ruleset.
- [Octo STS](https://github.com/octo-sts/app) (Apache-2.0, Chainguard) runs as a Cloud Run service in that project and exchanges OIDC tokens for installation tokens according to trust policies checked into each repository (`.github/chainguard/<name>.sts.yaml`).
- Everything in Google Cloud is infrastructure as code (Terraform) in wol-sok-mono, applied by the owner.
- wol-sok-mono's release push moves to it; then the `bacteria-wars` release pieces (KMS key `github/release-app`, service account `github-release`, the provider's `nx-protected` admission, `tools/ci/release-app-token.mjs`) and the `wol-sok-mono-release` app are removed.

## Non-goals

- Migrating the keyless deploys (AWS OIDC role; Firebase and Play by Workload Identity in `bacteria-wars`). They need Google or AWS credentials, not GitHub tokens, and stay as they are.
- Octo STS's webhook (checks trust policies on pull requests) and its eventing, alerting and multi-region setup.
- Organizations: the owner's repositories live under the user account `WolfSoko`.

## Anti-goals (failure even if it works)

- **Anything that costs money while idle.** No load balancer, no minimum instances, no VPC connector, no always-on runner. Idle cost must stay at cents a month (KMS key version, state bucket).
- **A token service that hands out more than a policy allows**, or accepts tokens from repositories outside the owner's, or from a fork's pull request.
- **Infrastructure changed by hand** without the code knowing it.

## Constraints

- `wol-sok-infra` is a new Google Cloud project; Cloud Run and KMS need a billing account linked to it.
- The GitHub App must be created and installed by the owner in the browser (GitHub has no API for creating an app without the manifest flow, which also needs the browser). Its private key is downloaded once, imported into KMS, and deleted.
- Octo STS's own Terraform module (`modules/app`) is not usable as is: it requires a VPC per region, a global load balancer (fixed monthly cost), an eventing broker and alerting. This design writes a lean Terraform configuration of its own and takes only the container image from upstream.
- Cloud Run can pull public images from Docker Hub and Artifact Registry, not from `ghcr.io`.
- The repository's conventions apply: Conventional Commits with a valid scope, `nx format:write`, a new Nx project per new tool, no secrets in source.

## Approaches considered

1. **Self-host Octo STS on Cloud Run** (chosen). Proven OIDC verification and policy engine maintained by Chainguard, scale-to-zero Cloud Run, key in KMS. Trade-off: we run third-party code holding our key, so the image is pinned by digest and updated deliberately.
2. **Own broker** (a ~200-line TypeScript Cloud Run function in wol-sok-mono). Full control and fits the monorepo, but we would own the security-critical OIDC verification. Rejected for that.
3. **No service** (generalize today's Google token exchange per repository). Cheapest, but the job holds signing ability and every repository needs infrastructure changes. Rejected: the owner asked for a function that serves any repository.

The owner picked 1.

## Decided by the owner

- Octo STS on Cloud Run, nothing that costs money while idle, infrastructure as code, a new project named `wol-sok-infra`, the code in wol-sok-mono.
- **Two apps.** A ruleset's bypass list names an app, not a policy: every token of a bypassing app with `contents: write` can push past the checks. So only a release-only app is ever a bypass actor, and a policy that gets write access by mistake through the ordinary app still cannot skip the checks.

## Proposed design (calls made here, open to the owner's correction)

### Google Cloud (`wol-sok-infra`)

- **Bootstrap** (once, by the owner, a script in the repo): create the project `wol-sok-infra`, link the billing account, create the Terraform state bucket (`wol-sok-infra-tfstate`, versioned, in `europe-west1`). Everything after that is Terraform.
  - The owner's Google account has **no Google Cloud organization** (checked 2026-12-16), so no org policy (domain-restricted sharing, ingress restrictions) blocks the public `allUsers` invoker binding.
  - Billing account: `0191D8-F000EC-6E8014` ("Mein Rechnungskonto 2", owner's choice on 2026-12-16): "Mein Rechnungskonto 1" holds five projects, Google's limit.
  - A budget on the project (proposed: 1 EUR a month, alerts at 50 % and 100 %, by e-mail to the billing account's admins) guards the no-idle-cost anti-goal; it is Terraform too (`google_billing_budget`, Billing Budget API).
- **OIDC subject**: wol-sok-mono uses GitHub's default `sub` template (checked through `actions/oidc/customization/sub` on 2026-12-16), so an environment job's subject is `repo:<owner>/<repo>:environment:<name>`.
- **Terraform** (in `infra/wol-sok-infra/`, Google provider, state in that bucket):
  - APIs: Cloud Run, Cloud KMS, IAM, Logging.
  - KMS key ring `octo-sts` (global) and one key per app (`app-signing-key-<app id>`): `ASYMMETRIC_SIGN`, `RSA_SIGN_PKCS1_2048_SHA256`, import only, no initial version. The apps (id, name, key version) are a Terraform variable; a key version is set after its import.
  - Service account `octo-sts` with `roles/cloudkms.signer` on those keys only, and log writing.
  - Cloud Run v2 service `octo-sts` in `europe-west1`: image pinned by digest, min instances 0, max instances 2, ingress all (no load balancer; GitHub's runners call it from the internet), unauthenticated invocation allowed (the service authenticates callers itself by their OIDC token), the app configuration for both apps (Octo STS's multi-app form: `GITHUB_APP_IDS`/`KMS_KEYS`, or its YAML config with `app_name` so a trust policy can pin the app it is served by), `STS_DOMAIN` set to the service's own `*.run.app` host, which Cloud Run derives deterministically from service name, project number and region.
  - Outputs: the service URL (the audience workflows use).
- **Image**: `chainguard/octo-sts` from Docker Hub if that image is current and published by Chainguard; otherwise an Artifact Registry remote repository in `wol-sok-infra` that proxies `ghcr.io/octo-sts/app`. Pinned by digest in a Terraform variable either way; updates are deliberate commits.
- **Cost**: Cloud Run requests fall inside the free tier at this volume; idle cost is the KMS key version and the state bucket, a few cents a month.

### GitHub

- Two new private apps on the owner's account, both installed on **selected repositories** (wol-sok-mono first):
  - `wol-sok-sts`: the union of what ordinary trust policies may hand out, starting with **Contents: read** (Octo STS reads the policy files with it) and Metadata; more permissions when a policy needs them. Never on a bypass list.
  - `wol-sok-release`: **Contents: read and write** and Metadata, nothing else. The only app on a ruleset's bypass list.
- Each private key is generated right before its import into KMS (the procedure in `tools/ci/google-deploy-identity.mjs`' header) and deleted afterwards.
- wol-sok-mono's `main` ruleset bypass list gets `wol-sok-release` in place of `wol-sok-mono-release`.
- Every trust policy pins the app that serves it (`app`), and a test in wol-sok-mono fails a policy that pins `wol-sok-release` for anything but the release identity, or that grants `contents: write` through it outside `release.sts.yaml`.

### wol-sok-mono

- Trust policy `.github/chainguard/release.sts.yaml`: issuer `https://token.actions.githubusercontent.com`, subject of the version job (`repo:WolfSoko/wol-sok-mono:environment:nx-protected`), and a claim pattern pinning `job_workflow_ref` to `WolfSoko/wol-sok-mono/.github/workflows/release.yml@refs/heads/main` and `ref` to `refs/heads/main`; app `wol-sok-release`; permissions `contents: write`.
- `release.yml`'s version job takes the token with `octo-sts/action` (pinned by commit SHA), scope `WolfSoko/wol-sok-mono`, identity `release`, and the sparse checkout, the Google sign-in and `release-app-token.mjs` go. The revoke at the end of the job stays.
- `tools/ci/release-token.test.mjs` is rewritten for the new steps; a test keeps every policy file's `subject`/`claim_pattern` pinned to a ref of `main` or a `v*` tag, never a pull request.
- An Nx project for the Terraform folder (tag `infra`, `tools`-like, never deployed by `deploy.yml`): targets `fmt-check` and `validate` cached and run in CI; `plan` and `apply` run by the owner. `terraform` comes from the owner's machine; CI installs a pinned version for `validate`.

### Migration order

1. Bootstrap the project, apply Terraform without a key version (service not yet serving).
2. Owner creates and installs `wol-sok-sts` and `wol-sok-release`, generates their keys; import both into KMS; set the key versions; apply.
3. Smoke test: a dispatch-only workflow in wol-sok-mono that exchanges a token with a test policy and lists the installation's repositories.
4. Switch `release.yml` to Octo STS; swap the bypass actor; watch a release.
5. Remove the old release pieces in `bacteria-wars` (via `google-deploy-identity.mjs`, then apply), the `wol-sok-mono-release` app, `RELEASE_APP_CLIENT_ID`, and `PAT_TOKEN`.

## Left to the builder

- Terraform and provider versions (current stable), file layout inside `infra/wol-sok-infra/`, variable names.
- Exact Octo STS environment variables beyond the three above (read from the pinned release's README), log level.
- The smoke test workflow's shape.
- How the Nx project wraps Terraform (`nx:run-commands`), and whether `validate` needs a local backend override in CI.
