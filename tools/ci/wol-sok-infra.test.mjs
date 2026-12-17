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
const tfvars = () => JSON.parse(read('terraform.tfvars.json'));

void describe('wol-sok-infra Terraform', () => {
  void it('costs nothing while idle', () => {
    const cloudRun = read('cloud-run.tf');
    assert.match(cloudRun, /min_instance_count\s*=\s*0\b/);
    assert.match(cloudRun, /max_instance_count\s*=\s*2\b/);
    for (const { file, text } of terraformFiles()) {
      for (const costly of [
        'resource "google_compute_',
        'google_vpc_access_connector',
        'vpc_access',
      ]) {
        assert.ok(!text.includes(costly), `${file} holds ${costly}`);
      }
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

  void it('creates no service without keys', () => {
    assert.match(
      read('cloud-run.tf'),
      /count\s*=\s*alltrue\(\[for app in var\.github_apps : app\.key_version > 0\]\)/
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

  void it('ci runs the Terraform check on every run', () => {
    const workflow = parse(
      readFileSync(join(ROOT, '.github/workflows/ci-cd.yml'), 'utf8')
    );
    const steps = Object.values(workflow.jobs).flatMap(
      (job) => job.steps ?? []
    );
    const check = steps.find(
      (step) => step.name === 'Terraform of wol-sok-infra is valid'
    );
    assert.ok(
      check,
      'ci-cd.yml has the step "Terraform of wol-sok-infra is valid"'
    );
    assert.equal(check.if, undefined);
    assert.equal(check['continue-on-error'], undefined);
    assert.match(check.run, /terraform fmt -check -recursive/);
    assert.match(check.run, /terraform init -backend=false/);
    assert.match(check.run, /terraform validate/);
  });
});
