# Octo STS token service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run Octo STS on Cloud Run in a new Google Cloud project `wol-sok-infra`, set up as Terraform code in wol-sok-mono, and move wol-sok-mono's release push to it.

**Architecture:** A bootstrap script creates the project and the Terraform state bucket. Terraform (`infra/wol-sok-infra/`) creates everything else: KMS keys, the service account, an Artifact Registry remote repository for `ghcr.io`, the Cloud Run service and a budget. Trust policies in `.github/chainguard/` decide who gets which token, and a `node --test` suite keeps the policies and the Terraform code within the design's limits.

**Tech Stack:** Terraform (Google provider), Cloud Run v2, Cloud KMS, Artifact Registry, `ghcr.io/octo-sts/app`, `octo-sts/action`, Node 24 `node:test` with `yaml` 2.9 (already installed).

**Spec:** `docs/specs/2026-12-16-octo-sts-token-service-design.md`

## Status (2026-12-17)

- **Tasks 1-6 are done and proven.** Seven releases (v74.231.0 to v74.232.4) were pushed to `main` by `wol-sok-release[bot]` with a token from Octo STS. In Task 6 only Step 7 is open: `wol-sok-mono-release` (6250011) is still on the bypass list.
- **Task 7 is done** (2026-12-17, owner-confirmed): the provider admits only `aws-cdk`, the service account `github-release` and the variable `RELEASE_APP_CLIENT_ID` are deleted, and version 1 of the KMS key `release-app` is destroyed on 2027-01-16 (restorable until then). The deletions ran once through `gcloud`; the script got no `cleanupSteps()`, which would have been dead code after one run. Revoking the PAT is the owner's.
- **Task 8:** the CLAUDE.md section is on `main`; the #3473 spec is kept in PR #3489.
- **Reviewed** (2026-12-17) by a fresh reviewer: nothing critical. Fixed: adding an app without a key no longer stops the service, Renovate no longer merges `octo-sts/action` by itself, and the idle-cost test allows only the resource types in use.
- **Added after the review:** `OCTOSTS_ALLOWED_ISSUERS` admits GitHub Actions only, and `wol-sok-infra:validate` runs by itself on a fresh checkout, cached, through `nx affected` in CI.
- **Deferred from the review (minor):**
  - `sts-policies.test.mjs` does not refuse an `audience_pattern`, and `wol-sok-infra.test.mjs` misses `cloudkms.signer` granted on the key ring or through a project binding.
  - The docs call `wol-sok-release` the only bypass actor; maintainers and admins bypass too (and the old app until Task 6 Step 7).
  - The version job's `GITHUB_TOKEN` keeps `contents: write`, which it probably no longer needs.
  - CLAUDE.md should say "tokens beyond the job's own `GITHUB_TOKEN`".
- **Changed while building:** app ids are quoted strings (`app: "6252318"`), since Octo STS's schema refuses a number, and the bootstrap also enables the Cloud Resource Manager and Service Usage APIs.

## Global Constraints

- Project `wol-sok-infra`, region `europe-west1`, billing account `0191D8-F000EC-6E8014`, state bucket `wol-sok-infra-tfstate` (versioned).
- Nothing that costs money while idle: Cloud Run `min_instance_count = 0`, `max_instance_count = 2`. No load balancer, VPC, VPC connector, Serverless NEG or other `google_compute_*` resource.
- Budget: 1 EUR a month, alerts at 50 % and 100 %.
- Apps: `wol-sok-sts` (Contents: read, Metadata) and `wol-sok-release` (Contents: read and write, Metadata). Only `wol-sok-release` goes on a bypass list.
- Octo STS runs in flat mode with `GITHUB_APP_IDS`/`KMS_KEYS` and `OCTOSTS_REQUIRE_APP_PIN=true`. Every policy pins its app by **numeric app id** (`app: <id>`); flat mode has no `app_name`. Without the pin requirement, an unpinned policy could be served by the release app.
- `STS_DOMAIN` = `octo-sts-<project number>.europe-west1.run.app`. Cloud Run's deterministic URL, built from `data.google_project` (referencing the service's own `uri` would be a cycle).
- Image: `europe-west1-docker.pkg.dev/wol-sok-infra/ghcr/octo-sts/app@sha256:<digest>`, pinned by digest. `chainguard/octo-sts` does not exist on Docker Hub (checked 2026-12-16). Check the digest with cosign before pinning it (README: `--certificate-identity-regexp '^https://github\.com/octo-sts/app/\.github/workflows/container\.yaml@refs/tags/v.*$'`).
- wol-sok-mono's OIDC subject is name-only (`repo:WolfSoko/wol-sok-mono:...`): the repo is older than GitHub's immutable-subject default.
- `octo-sts/action` pinned by commit SHA, with `domain` set to the host without a scheme. Its post step revokes the token itself.
- No secret in the repo. The app ids, key versions, project number and image digest are not secrets and are committed.
- Commit scopes: `wol-sok-infra` (the new Nx project), `github`, `tools`. Run `npx nx format:write` before each commit.

## Review Focus

1. **A policy pins the release app outside `release.sts.yaml`, or a new policy forgets its pin.** Expected: `sts-policies.test.mjs` fails, and the server refuses it too (`OCTOSTS_REQUIRE_APP_PIN`). Tests: Task 4.
2. **A pull request or fork workflow asks for a release token.** Expected: refused. The subject must be an environment or the `main` ref, `ref` must be pinned to `refs/heads/main`, and `job_workflow_ref` must be pinned to a file on `main`. Tests: Task 4.
3. **Someone adds a load balancer, a minimum instance or a VPC connector to the Terraform code.** Expected: `wol-sok-infra.test.mjs` fails. Tests: Task 2.
4. **Terraform is applied before any key exists (`key_version = 0`).** Expected: no Cloud Run service is created (it would crash without keys), and everything else applies. Tests: Task 2.
5. **Octo STS is down or slow at release time (cold start).** Expected: the version job fails visibly. Main is not pushed, and the next release run tries again. The action's own error goes to the log and nothing retries silently. Test: the Task 5 smoke run measures a cold exchange; record its time in the README.

---

### Task 1: Bootstrap script for the project and the state bucket

**Files:**

- Create: `tools/infra/wol-sok-infra-bootstrap.mjs`
- Test: `tools/infra/wol-sok-infra-bootstrap.test.mjs`

**Interfaces:**

- Produces: `bootstrapSteps(): Array<{ name: string, args: string[] }>` (gcloud arguments, same shape as `steps` in `tools/ci/google-deploy-identity.mjs`); `main()` runs them through `GCLOUD` (env, default `gcloud`) and skips a step whose describe call finds the resource already there.

- [x] **Step 1: Write the failing test** `bootstrap creates the project, links billing and makes a versioned state bucket`. Assert the step names in order are `project`, `billing`, `storage-api`, `bucket`. Assert args contain `projects create wol-sok-infra`, `billing projects link wol-sok-infra --billing-account=0191D8-F000EC-6E8014`, `services enable storage.googleapis.com --project=wol-sok-infra`, and `storage buckets create gs://wol-sok-infra-tfstate --project=wol-sok-infra --location=europe-west1 --uniform-bucket-level-access --public-access-prevention` plus a step setting `--versioning`.
- [x] **Step 2: Run it and see it fail.** `node --test tools/infra/wol-sok-infra-bootstrap.test.mjs` → FAIL (module not found).
- [x] **Step 3: Implement it.** Mirror `google-deploy-identity.mjs`: a header that says what it does and that it runs once by the owner, an idempotent run, and secrets never printed.
- [x] **Step 4: Run it and see it pass.** Same command → PASS.
- [x] **Step 5: Commit** `chore(tools): bootstrap of the wol-sok-infra project and its Terraform state`.
- [x] **Step 6 (owner, with the agent):** run it with `GCLOUD=".../gcloud.cmd" node tools/infra/wol-sok-infra-bootstrap.mjs`. Then `gcloud projects describe wol-sok-infra --format="value(projectNumber)"`, and note the number for Task 2.

### Task 2: Terraform for `wol-sok-infra` and its guard test

**Files:**

- Create in `infra/wol-sok-infra/`: `versions.tf` (backend `gcs`, bucket `wol-sok-infra-tfstate`, prefix `octo-sts`), `variables.tf`, `apis.tf`, `kms.tf`, `service-account.tf`, `registry.tf`, `cloud-run.tf`, `budget.tf`, `outputs.tf`, `terraform.tfvars.json`, `project.json`, `README.md`, `.gitignore` (`.terraform/`, `*.tfplan`; keep `.terraform.lock.hcl` committed)
- Create: `tools/ci/wol-sok-infra.test.mjs`
- Modify: `tools/project.json` (test inputs: add `{workspaceRoot}/infra/**/*` and `{workspaceRoot}/.github/chainguard/**/*`)

**Interfaces:**

- Produces: `terraform.tfvars.json`, the single source of the apps: `{ "project_id": "wol-sok-infra", "region": "europe-west1", "billing_account": "0191D8-F000EC-6E8014", "image": "<ref@digest>", "github_apps": [{ "name": "wol-sok-sts", "app_id": 0, "key_version": 0 }, { "name": "wol-sok-release", "app_id": 0, "key_version": 0 }] }`. Tasks 3–5 read `github_apps` from it.
- Produces: the Terraform output `sts_domain` (string, host without a scheme).
- Produces: the Nx project `wol-sok-infra` (tag `infra-terraform`, no deploy target) with `nx:run-commands` targets `init`, `validate`, `plan` and `apply`, all uncached and run in `{projectRoot}`.

- [x] **Step 1: Write the failing test** `tools/ci/wol-sok-infra.test.mjs`. It reads every `infra/wol-sok-infra/*.tf` as text and `terraform.tfvars.json` as JSON. Tests:
  - `costs nothing while idle`: `cloud-run.tf` matches `/min_instance_count\s*=\s*0\b/` and `/max_instance_count\s*=\s*2\b/`. No `.tf` file contains `resource "google_compute_`, `google_vpc_access_connector` or `vpc_access`.
  - `pins the image by digest from the ghcr remote`: `image` in the tfvars matches `/^europe-west1-docker\.pkg\.dev\/wol-sok-infra\/ghcr\/octo-sts\/app@sha256:[0-9a-f]{64}$/`.
  - `requires app pins and names both apps`: `cloud-run.tf` contains `OCTOSTS_REQUIRE_APP_PIN` with `"true"`. The tfvars apps are exactly `wol-sok-sts` and `wol-sok-release`.
  - `creates no service without keys`: `cloud-run.tf` contains a `count` that depends on every `key_version > 0`.
  - `signer only on the app keys`: no `.tf` file grants `roles/cloudkms.signer` at project level (`google_project_iam_member` with that role).
  - `budget is 1 EUR with 50 and 100 percent`: `budget.tf` contains `units = "1"`, `currency_code = "EUR"`, threshold `0.5` and `1.0`.
- [x] **Step 2: Run it and see it fail.** `node --test tools/ci/wol-sok-infra.test.mjs` → FAIL (no files).
- [x] **Step 3: Write the Terraform.** Values:
  - APIs: `run`, `cloudkms`, `artifactregistry`, `iam`, `logging` and `billingbudgets` (`google_project_service`, `disable_on_destroy = false`).
  - KMS: key ring `octo-sts` (global). One `google_kms_crypto_key` per app, `app-signing-key-${app_id}`, with `ASYMMETRIC_SIGN`, `RSA_SIGN_PKCS1_2048_SHA256`, `import_only = true`, `skip_initial_version_creation = true` and `prevent_destroy`. Create keys only for apps with `app_id > 0`.
  - Service account: `octo-sts` with `roles/cloudkms.signer` per key (`google_kms_crypto_key_iam_member`) and `roles/logging.logWriter`.
  - Artifact Registry: `ghcr`, `DOCKER`, `REMOTE_REPOSITORY`, custom upstream `https://ghcr.io`.
  - Cloud Run v2 service `octo-sts`: `ingress = "INGRESS_TRAFFIC_ALL"`, `deletion_protection = false`, `count` as tested. Env: `GITHUB_APP_IDS` (ids joined with `,`), `KMS_KEYS` (`<key id>/cryptoKeyVersions/<key_version>`, in the same order), `STS_DOMAIN` (from `data.google_project.number`), `OCTOSTS_REQUIRE_APP_PIN=true` and `OCTOSTS_OIDC_BLOCK_PRIVATE_IPS=true`. CPU 1, memory 512Mi, `cpu_idle = true`. Bind `google_cloud_run_v2_service_iam_member` `roles/run.invoker` to `allUsers`.
  - Budget: `google_billing_budget` on the project with the values from the test, `provider` with `user_project_override = true` and `billing_project = var.project_id`.
  - Outputs: `sts_domain`, `service_url`.
  - README: owner steps (install Terraform with `winget install -e --id Hashicorp.Terraform`, `gcloud auth application-default login`, `npx nx run wol-sok-infra:init|plan|apply`), the key import procedure (copy it from `google-deploy-identity.mjs`' header, with key ring `octo-sts` and key `app-signing-key-<id>`), and how to update the image (new digest, cosign check).
  - For now, `image` holds the digest of the latest `ghcr.io/octo-sts/app` release at build time, checked with cosign.
- [x] **Step 4: Run it and see it pass.** `node --test tools/ci/wol-sok-infra.test.mjs` → PASS.
- [x] **Step 5: Validate.** `npx nx run wol-sok-infra:init -- -backend=false` then `npx nx run wol-sok-infra:validate` → `Success! The configuration is valid.` `terraform fmt -check -recursive infra/wol-sok-infra` → no output.
- [x] **Step 6: Add the CI step.** In `ci-cd.yml`, next to "Target inputs name existing files", add the uncached step "Terraform of wol-sok-infra is valid": `hashicorp/setup-terraform` pinned by SHA (`terraform_version` the same as `required_version`), then `terraform fmt -check -recursive` and `init -backend=false && validate` in `infra/wol-sok-infra`. Add the test `ci runs the Terraform check on every run` to `wol-sok-infra.test.mjs`: the step exists in `ci-cd.yml` without `if:` or `continue-on-error`.
- [x] **Step 7: Commit** `feat(wol-sok-infra): Terraform for the Octo STS token service`.
- [x] **Step 8 (owner, with the agent):** `npx nx run wol-sok-infra:init` and `apply`. Expected: APIs, key ring, service account, registry and budget are created, and no Cloud Run service yet.

### Task 3: Apps, keys and the service going live (owner, with the agent)

**Files:**

- Modify: `infra/wol-sok-infra/terraform.tfvars.json` (app ids, key versions)

- [x] **Step 1 (owner):** Create the private apps `wol-sok-sts` and `wol-sok-release` on the account with the permissions in Global Constraints. No webhook, no callback URL. Install both on wol-sok-mono only. Generate one private key each. Give the agent the app ids.
- [x] **Step 2:** Put the app ids into the tfvars and `apply`. Expected: two keys `app-signing-key-<id>`.
- [x] **Step 3:** Import each `.pem` with the README procedure (`CLOUDSDK_PYTHON_SITEPACKAGES=1`, `CLOUDSDK_PYTHON` the bundled Python). Expected: `cryptoKeyVersions/1` `ENABLED` per key. The owner then deletes both `.pem` files.
- [x] **Step 4:** Set `key_version: 1` for both and `apply`. Expected: the Cloud Run service exists, `terraform output sts_domain` prints the host, and `curl -s -o /dev/null -w "%{http_code}" https://<sts_domain>/` answers (not 5xx) after a cold start.
- [x] **Step 5: Run the guard tests and commit.** `node --test tools/ci/wol-sok-infra.test.mjs` → PASS. Commit `feat(wol-sok-infra): app ids and key versions of wol-sok-sts and wol-sok-release`.

### Task 4: Trust policies and their guard test

**Files:**

- Create: `.github/chainguard/smoke.sts.yaml`, `.github/chainguard/release.sts.yaml`
- Create: `tools/ci/sts-policies.test.mjs`

**Interfaces:**

- Consumes: `github_apps` from `infra/wol-sok-infra/terraform.tfvars.json` (Task 2).
- Produces: identity `smoke` (app `wol-sok-sts`, `contents: read`, subject `repo:WolfSoko/wol-sok-mono:ref:refs/heads/main`, `claim_pattern.job_workflow_ref: WolfSoko/wol-sok-mono/\.github/workflows/octo-sts-smoke\.yml@refs/heads/main`). Identity `release` (app `wol-sok-release`, `contents: write`, subject `repo:WolfSoko/wol-sok-mono:environment:nx-protected`, `claim_pattern.ref: refs/heads/main`, `claim_pattern.job_workflow_ref: WolfSoko/wol-sok-mono/\.github/workflows/release\.yml@refs/heads/main`). Both have `issuer: https://token.actions.githubusercontent.com` and the schema comment of the README.

- [x] **Step 1: Write the failing test** `tools/ci/sts-policies.test.mjs`. It parses every `.github/chainguard/*.sts.yaml` with `yaml` and maps app names to ids from the tfvars. Tests:
  - `every policy pins a configured app by id`: `app` is a number found in `github_apps`.
  - `only the release policy uses the release app`: a policy whose `app` is the `wol-sok-release` id is named `release.sts.yaml`.
  - `write access only through the release policy`: a policy outside `release.sts.yaml` grants no permission `write` or `admin`. Remove this check, with its reason, once a policy needs write access through `wol-sok-sts`.
  - `exact GitHub issuer, never a pattern`: `issuer` equals `https://token.actions.githubusercontent.com`, and there is no `issuer_pattern`.
  - `never a pull request`: `subject` (no `subject_pattern` allowed) ends in `:ref:refs/heads/main`, `:ref:refs/tags/v<...>` or `:environment:<name>`. `claim_pattern.job_workflow_ref` exists and ends in `@refs/heads/main`. An environment subject also pins `claim_pattern.ref` to `refs/heads/main`.
  - `release policy grants exactly contents write`: `permissions` deep-equals `{ contents: 'write' }`.
- [x] **Step 2: Run it and see it fail.** `node --test tools/ci/sts-policies.test.mjs` → FAIL (no policies).
- [x] **Step 3: Write both policies** per the Interfaces block.
- [x] **Step 4: Run it and see it pass.** Same command → PASS. Also add a negative check with a temporary copy: edit `smoke.sts.yaml` to use the release id and confirm the test fails; revert.
- [x] **Step 5: Commit** `chore(github): Octo STS trust policies for the smoke test and the release push`.

### Task 5: Smoke test workflow

**Files:**

- Create: `.github/workflows/octo-sts-smoke.yml`
- Modify: `tools/ci/sts-policies.test.mjs`

**Interfaces:**

- Consumes: `sts_domain` (Task 3, committed as a literal), identity `smoke` (Task 4).
- Produces: the convention later tasks use: workflows call `octo-sts/action@<sha>` with `domain: <sts_domain literal>`.

- [x] **Step 1: Write the failing test** `workflows use one pinned Octo STS action and domain`. Every `uses: octo-sts/action@` in `.github/workflows/*.yml` is a 40-hex SHA. Every `domain:` given to it is the same literal and ends in `.europe-west1.run.app`.
- [x] **Step 2: Run it and see it fail.** FAIL (no workflow).
- [x] **Step 3: Write the workflow.** It runs on `workflow_dispatch` only, `permissions: id-token: write, contents: read`. One job: the action with `scope: WolfSoko/wol-sok-mono` and `identity: smoke`, then `gh api repos/WolfSoko/wol-sok-mono --jq .full_name` with `GH_TOKEN` from the action's output, and the time of the exchange step noted with `date +%s` before and after.
- [x] **Step 4: Run it and see it pass.** Run the test → PASS. Commit `chore(github): dispatch-only smoke test of the Octo STS service`, push to main, then `gh workflow run octo-sts-smoke.yml` and watch it. Expected: green, the log prints `WolfSoko/wol-sok-mono`, and the post step prints `Token was revoked!`. Record the cold exchange time in the README.

### Task 6: Release push through Octo STS

**Files:**

- Modify: `.github/workflows/release.yml` (version job)
- Modify: `tools/ci/release-token.test.mjs`
- Delete: `tools/ci/release-app-token.mjs`

**Interfaces:**

- Consumes: identity `release` (Task 4), the action convention (Task 5).

- [x] **Step 1: Rewrite the test.** `tools/ci/release-token.test.mjs`:
  - Keep `no workflow reads PAT_TOKEN or RELEASE_APP_PRIVATE_KEY`, and add `RELEASE_APP_CLIENT_ID`.
  - Replace the KMS tests with: `the version job gets its push token from Octo STS`. The version job has `id-token: write`. Its first step is the action with `scope: WolfSoko/wol-sok-mono` and `identity: release`. The checkout's `token` is that step's `outputs.token`. No step names `google-github-actions/auth`, `release-app-token.mjs` or `installation/token`, since the action's post step revokes.
- [x] **Step 2: Run it and see it fail.** `node --test tools/ci/release-token.test.mjs` → FAIL.
- [x] **Step 3: Change the version job** to match the test and delete `release-app-token.mjs`.
- [x] **Step 4: Run the tests and see them pass.** `node --test tools/ci/release-token.test.mjs tools/ci/sts-policies.test.mjs tools/ci/deploy-workflow.test.mjs` → PASS.
- [x] **Step 5 (owner, before the push):** in the ruleset "Main", add `wol-sok-release` as a bypass actor (always). Keep `wol-sok-mono-release` until Step 7.
- [x] **Step 6: Commit and push.** Commit `chore(github): release push with a token from Octo STS`, push to main, and watch the next release run. Expected: the version job checks out with the Octo STS token, pushes `chore(release): publish` and the tags, and the post step prints `Token was revoked!`.
- [ ] **Step 7 (owner, once green):** remove `wol-sok-mono-release` from the bypass list and delete that app.

### Task 7: Remove the old release pieces in `bacteria-wars`

**Files:**

- Modify: `tools/ci/google-deploy-identity.mjs`, `tools/ci/google-deploy-identity.test.mjs`
- Modify: `apps/bacteria-wars-android/README.md` only if it mentions the release app (check with grep)

- [x] **Step 1: Write the failing test.** `the provider admits only the deploy environment`: the provider condition is `assertion.repository_id == '428965855' && assertion.environment == 'aws-cdk'`. No step creates `github-release`, the key ring `github` or the key `release-app`. `cleanupSteps()` destroys `release-app` version 1, deletes the service account `github-release` and removes the `environment_ref` mapping.
- [x] **Step 2: Run it and see it fail.** `node --test tools/ci/google-deploy-identity.test.mjs` → FAIL.
- [x] **Step 3: Implement it.** Remove the release constants and steps, and add `cleanupSteps()`, run with `--cleanup`. KMS key rings and keys cannot be deleted, so destroying the version is the end state; say so in the header.
- [x] **Step 4: Run it and see it pass.** Same command → PASS.
- [x] **Step 5: Apply.** `node tools/ci/google-deploy-identity.mjs` then `--cleanup` (confirmed with the owner first). Then `gh variable delete RELEASE_APP_CLIENT_ID --env nx-protected` and `gh secret delete PAT_TOKEN`. The owner revokes the PAT in their GitHub settings.
- [x] **Step 6: Commit** `chore(tools): drop the release app's signing in bacteria-wars`.

### Task 8: Documentation

**Files:**

- Modify: `CLAUDE.md`: a short "Token service (Octo STS)" section under Security. It covers the project `wol-sok-infra`, Terraform in `infra/wol-sok-infra` applied by the owner, policies in `.github/chainguard/` pinned by app id, and the guard tests `sts-policies.test.mjs` and `wol-sok-infra.test.mjs`. It says only `wol-sok-release` may bypass rulesets, and that a new repository installs the app it needs and adds its own policies.
- Modify: the #3473 spec and plan on branch `claude/epic-allen-igfpjd`, plus a comment on #3473. Record the PAT replacement, the KMS interim, the Octo STS switch, the deletions and the deploy-tag warning change.

- [x] **Step 1:** Write both. Run `npx nx format:write`.
- [x] **Step 2: Commit** `docs(tools): Octo STS token service in CLAUDE.md` and push. Push the #3473 branch and post the issue comment.
