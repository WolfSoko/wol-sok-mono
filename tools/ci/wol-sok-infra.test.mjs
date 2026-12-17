// Keeps the Terraform of wol-sok-infra (the Octo STS token service,
// docs/specs/2026-12-16-octo-sts-token-service-design.md) within the design's
// limits: nothing that costs money while idle, the image pinned by digest,
// app pins required, no service without keys, and the budget as designed.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { parse } from 'yaml';

const ROOT = join(dirname(import.meta.filename), '../..');
const INFRA = join(ROOT, 'infra/wol-sok-infra');

const read = (file) => readFileSync(join(INFRA, file), 'utf8');
const terraformFiles = () =>
  readdirSync(INFRA)
    .filter((file) => file.endsWith('.tf'))
    .map((file) => ({ file, text: read(file) }));
/** None of these costs anything while the service is idle. */
const RESOURCE_TYPES = [
  'google_artifact_registry_repository',
  'google_billing_budget',
  'google_cloud_run_v2_service',
  'google_cloud_run_v2_service_iam_member',
  'google_kms_crypto_key',
  'google_kms_crypto_key_iam_member',
  'google_kms_key_ring',
  'google_project_iam_member',
  'google_project_service',
  'google_service_account',
];
const tfvars = () => JSON.parse(read('terraform.tfvars.json'));

void describe('wol-sok-infra Terraform', () => {
  void it('costs nothing while idle', () => {
    const cloudRun = read('cloud-run.tf');
    assert.match(cloudRun, /min_instance_count\s*=\s*0\b/);
    assert.match(cloudRun, /max_instance_count\s*=\s*2\b/);
    for (const { file, text } of terraformFiles()) {
      for (const [, type] of text.matchAll(/^\s*resource\s+"?([\w-]+)/gm)) {
        assert.ok(RESOURCE_TYPES.includes(type), `${file} adds a ${type}`);
      }
      for (const [, count] of text.matchAll(
        /\bmin_instance_count\s*=\s*(.+)/g
      )) {
        assert.equal(count.trim(), '0', `${file} keeps instances running`);
      }
      for (const costly of ['vpc_access', 'manual_instance_count']) {
        assert.ok(!text.includes(costly), `${file} holds ${costly}`);
      }
    }
  });

  void it('is all in the .tf files and the one tfvars file checked here', () => {
    const files = readdirSync(INFRA);
    assert.deepEqual(
      files.filter((file) => file.endsWith('.tf.json')),
      []
    );
    assert.deepEqual(
      files.filter((file) => /\.tfvars(\.json)?$/.test(file)),
      ['terraform.tfvars.json']
    );
    for (const { file, text } of terraformFiles()) {
      assert.doesNotMatch(text, /^\s*module\s/m, `${file} calls a module`);
    }
  });

  void it('pins the image by digest from the ghcr remote', () => {
    assert.match(
      tfvars().image,
      /^europe-west1-docker\.pkg\.dev\/wol-sok-infra\/ghcr\/octo-sts\/app@sha256:[0-9a-f]{64}$/
    );
  });

  void it('requires app pins and names both apps', () => {
    assert.match(
      read('cloud-run.tf'),
      /OCTOSTS_REQUIRE_APP_PIN"[\s\S]{0,80}"true"/
    );
    assert.deepEqual(
      tfvars().github_apps.map((app) => app.name),
      ['wol-sok-sts', 'wol-sok-release']
    );
  });

  void it('serves the apps that have a key, so a new one leaves the service running', () => {
    const cloudRun = read('cloud-run.tf');
    assert.match(
      cloudRun,
      /keyed_apps\s*=\s*\[for app in var\.github_apps : app if app\.key_version > 0\]/
    );
    assert.match(
      cloudRun,
      /count\s*=\s*length\(local\.keyed_apps\) > 0 \? 1 : 0/
    );
    assert.match(
      cloudRun,
      /"GITHUB_APP_IDS"\s*value\s*=\s*join\(",", \[for app in local\.keyed_apps : app\.app_id\]\)/
    );
    assert.match(
      cloudRun,
      /key_versions\s*=\s*\[\s*for app in local\.keyed_apps :/
    );
  });

  void it('grants signing only on the app keys', () => {
    for (const { file, text } of terraformFiles()) {
      const projectBindings = text
        .split('resource "google_project_iam_member"')
        .slice(1);
      for (const binding of projectBindings) {
        assert.ok(
          !binding.split('resource "')[0].includes('roles/cloudkms.signer'),
          `${file} grants cloudkms.signer on the project`
        );
      }
    }
  });

  void it('budget is 1 EUR with alerts at 50 and 100 percent', () => {
    const budget = read('budget.tf');
    assert.match(budget, /units\s*=\s*"1"/);
    assert.match(budget, /currency_code\s*=\s*"EUR"/);
    assert.match(budget, /threshold_percent\s*=\s*0\.5\b/);
    assert.match(budget, /threshold_percent\s*=\s*1(\.0)?\b/);
  });

  void it('takes tokens of GitHub Actions only', () => {
    assert.match(
      read('cloud-run.tf'),
      /"OCTOSTS_ALLOWED_ISSUERS"\s*value\s*=\s*"https:\/\/token\.actions\.githubusercontent\.com"/
    );
  });

  void it('validates on a fresh checkout, without the state bucket', () => {
    const { validate } = JSON.parse(read('project.json')).targets;
    assert.equal(validate.cache, true);
    assert.deepEqual(validate.options.commands, [
      'terraform fmt -check -recursive',
      'terraform init -backend=false -input=false',
      'terraform validate',
    ]);
    assert.equal(validate.options.parallel, false);
    // A data folder of its own: the owner's init holds the state bucket.
    assert.equal(validate.options.env.TF_DATA_DIR, '.terraform/validate');
    // A new Terraform version in ci-cd.yml makes the project affected.
    assert.ok(
      validate.inputs.includes('{workspaceRoot}/.github/workflows/ci-cd.yml')
    );
  });

  void it('is validated by ci on the main job, which has Terraform', () => {
    const { steps } = parse(
      readFileSync(join(ROOT, '.github/workflows/ci-cd.yml'), 'utf8')
    ).jobs.main;
    const check = steps.findIndex(
      (step) => step.name === 'Terraform of wol-sok-infra is valid'
    );
    assert.ok(check >= 0, 'ci-cd.yml validates the Terraform');
    assert.equal(steps[check].run, 'npx nx affected -t validate');
    assert.equal(steps[check].env?.NX_NO_CLOUD, true);
    assert.equal(steps[check].if, undefined);
    assert.equal(steps[check]['continue-on-error'], undefined);
    for (const before of ['nrwl/nx-set-shas@', 'hashicorp/setup-terraform@']) {
      const index = steps.findIndex((step) => step.uses?.startsWith(before));
      assert.ok(index >= 0 && index < check, `${before} runs before it`);
    }
  });
});
