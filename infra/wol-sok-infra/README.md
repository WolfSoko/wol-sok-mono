# wol-sok-infra: the Octo STS token service

GitHub Actions workflows in the owner's repositories exchange their OIDC token here for a short-lived GitHub App token. Which token they get is set by a trust policy in their repository (`.github/chainguard/<identity>.sts.yaml`). Design: [`docs/specs/2026-12-16-octo-sts-token-service-design.md`](../../docs/specs/2026-12-16-octo-sts-token-service-design.md).

- Google Cloud project `wol-sok-infra`, billing account "Mein Rechnungskonto 2", budget 1 EUR a month.
- Cloud Run service `octo-sts` in `europe-west1`, scaled to zero, with no load balancer. The image is [Octo STS](https://github.com/octo-sts/app), pulled from `ghcr.io` through the Artifact Registry remote repository `ghcr` and pinned by digest.
- Two GitHub Apps. Their keys live only in Cloud KMS (key ring `octo-sts`, one key `app-signing-key-<app id>` each):
  - `wol-sok-sts`: ordinary tokens.
  - `wol-sok-release`: pushes past a branch ruleset. It is the only app on a bypass list.
- Every trust policy names its app by id (`app: <id>`). The service refuses one that does not (`OCTOSTS_REQUIRE_APP_PIN`). `tools/ci/sts-policies.test.mjs` keeps wol-sok-mono's policies in line, and `tools/ci/wol-sok-infra.test.mjs` keeps this Terraform in line.

The project and the state bucket `wol-sok-infra-tfstate` were created once by `tools/infra/wol-sok-infra-bootstrap.mjs`. Everything else is in this folder.

## Applying a change

The owner applies changes. CI only runs `npx nx affected -t validate` (formatting and `terraform validate`, without the state bucket). The service takes OIDC tokens of GitHub Actions only (`OCTOSTS_ALLOWED_ISSUERS`).

```sh
winget install -e --id Hashicorp.Terraform     # once
gcloud auth application-default login           # once per machine
export GOOGLE_CLOUD_QUOTA_PROJECT=wol-sok-infra  # where the credentials name another quota project
npx nx run wol-sok-infra:init
npx nx run wol-sok-infra:plan
npx nx run wol-sok-infra:apply
```

## Adding an app's key

1. Create the app on GitHub. Put its id into `terraform.tfvars.json` with `key_version: 0`, and apply. This creates the empty key `app-signing-key-<id>`; the service keeps running for the other apps.
2. Generate a private key in the app's settings, then import it. The `.pem` never passes through Terraform or its state:

   ```sh
   gcloud kms import-jobs create app-import --keyring=octo-sts --location=global \
     --import-method=rsa-oaep-3072-sha256-aes-256 --protection-level=software \
     --project=wol-sok-infra
   openssl pkcs8 -topk8 -nocrypt -outform DER -in <app>.private-key.pem -out key.der
   CLOUDSDK_PYTHON_SITEPACKAGES=1 gcloud kms keys versions import --import-job=app-import \
     --keyring=octo-sts --location=global --key=app-signing-key-<id> \
     --algorithm=rsa-sign-pkcs1-2048-sha256 --target-key-file=key.der --project=wol-sok-infra
   ```

   An import job can be reused for three days. On Windows, gcloud's bundled Python needs `CLOUDSDK_PYTHON` set to it for the `cryptography` package.

3. Delete the `.pem` and `key.der`. Set `key_version` to the imported version (usually `1`), and apply. This redeploys the Cloud Run service with the new app (the first key creates the service).

## Updating Octo STS

Take the digest of the new release (`ghcr.io/octo-sts/app:<x.y.z>`) and check its signature:

```sh
cosign verify \
  --certificate-identity-regexp '^https://github\.com/octo-sts/app/\.github/workflows/container\.yaml@refs/tags/v.*$' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/octo-sts/app@sha256:<digest>
```

Then set `image` in `terraform.tfvars.json` to the remote repository's path with that digest, and apply. The current digest is release 0.14.4.

## Using it from a repository

1. Install the app the policy needs on the repository.
2. Add `.github/chainguard/<identity>.sts.yaml` with `app: <app id>`.
3. In the workflow, give the job `permissions: id-token: write` and add this step:

```yaml
- uses: octo-sts/action@<commit sha>
  id: octo-sts
  with:
    domain: <terraform output sts_domain>
    scope: <owner>/<repo>
    identity: <identity>
```

The action's post step revokes the token when the job ends.

`.github/workflows/octo-sts-smoke.yml` checks the service end to end; start it by hand after a change (`gh workflow run octo-sts-smoke.yml`). Its first run, against a cold service, took 4.9 s from the start of the action to the token (2026-12-16). The action retries the exchange by itself.
