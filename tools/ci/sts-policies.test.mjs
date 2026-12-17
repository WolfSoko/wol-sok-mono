// Keeps the Octo STS trust policies in .github/chainguard within the token
// service's design (docs/specs/2026-12-16-octo-sts-token-service-design.md):
// every policy names its app, only the release policy uses the release app
// (the one app on a ruleset's bypass list) or grants write access, and no
// policy hands a token to a pull request.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { parse } from 'yaml';

const ROOT = join(dirname(import.meta.filename), '../..');
const POLICY_DIR = join(ROOT, '.github/chainguard');
const WORKFLOWS = join(ROOT, '.github/workflows');
const STS_DOMAIN = 'octo-sts-498500447781.europe-west1.run.app';
const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com';
const RELEASE_POLICY = 'release.sts.yaml';

const apps = Object.fromEntries(
  JSON.parse(
    readFileSync(
      join(ROOT, 'infra/wol-sok-infra/terraform.tfvars.json'),
      'utf8'
    )
  ).github_apps.map((app) => [app.name, String(app.app_id)])
);

const policies = () =>
  readdirSync(POLICY_DIR)
    .filter((file) => file.endsWith('.sts.yaml'))
    .map((file) => ({
      file,
      policy: parse(readFileSync(join(POLICY_DIR, file), 'utf8')),
    }));

void describe('Octo STS trust policies', () => {
  void it('exist for the smoke test and the release push', () => {
    assert.deepEqual(
      policies()
        .map(({ file }) => file)
        .sort(),
      [RELEASE_POLICY, 'smoke.sts.yaml']
    );
  });

  void it('every policy pins a configured app by id', () => {
    for (const { file, policy } of policies()) {
      // Octo STS's schema types `app` as a string: a YAML number would not decode.
      assert.match(String(policy.app), /^\d+$/, `${file} pins its app by id`);
      assert.equal(typeof policy.app, 'string', `${file} quotes its app id`);
      assert.ok(
        Object.values(apps).includes(policy.app),
        `${file} pins a configured app`
      );
      assert.equal(
        policy.app_pattern,
        undefined,
        `${file} uses no app_pattern`
      );
    }
  });

  void it('only the release policy uses the release app', () => {
    for (const { file, policy } of policies()) {
      if (policy.app === apps['wol-sok-release']) {
        assert.equal(file, RELEASE_POLICY);
      }
    }
  });

  void it('grants write access only through the release policy', () => {
    // Drop this check, with its reason, once a policy needs write access
    // through wol-sok-sts; the release app stays the only one that bypasses.
    for (const { file, policy } of policies()) {
      if (file === RELEASE_POLICY) continue;
      for (const [permission, level] of Object.entries(
        policy.permissions ?? {}
      )) {
        assert.equal(level, 'read', `${file} grants ${permission}: ${level}`);
      }
    }
  });

  void it('trusts only the exact GitHub Actions issuer', () => {
    for (const { file, policy } of policies()) {
      assert.equal(policy.issuer, GITHUB_ISSUER, file);
      assert.equal(
        policy.issuer_pattern,
        undefined,
        `${file} has no issuer_pattern`
      );
    }
  });

  void it('never hands a token to a pull request', () => {
    for (const { file, policy } of policies()) {
      assert.equal(
        policy.subject_pattern,
        undefined,
        `${file} has an exact subject`
      );
      assert.match(
        policy.subject,
        /^repo:WolfSoko\/wol-sok-mono:(ref:refs\/heads\/main|ref:refs\/tags\/v[^:]+|environment:[\w-]+)$/,
        file
      );
      const claims = policy.claim_pattern ?? {};
      assert.match(
        claims.job_workflow_ref ?? '',
        /^WolfSoko\/wol-sok-mono\/\\\.github\/workflows\/[\w-]+\\\.ya?ml@refs\/heads\/main$/,
        `${file} pins job_workflow_ref to a workflow on main`
      );
      if (policy.subject.includes(':environment:')) {
        assert.equal(
          claims.ref,
          'refs/heads/main',
          `${file} pins the environment job to main`
        );
      }
    }
  });

  void it('release policy grants exactly contents write to release.yml', () => {
    const { policy } = policies().find(({ file }) => file === RELEASE_POLICY);
    assert.equal(policy.app, apps['wol-sok-release']);
    assert.equal(
      policy.subject,
      'repo:WolfSoko/wol-sok-mono:environment:nx-protected'
    );
    assert.equal(
      policy.claim_pattern.job_workflow_ref,
      'WolfSoko/wol-sok-mono/\\.github/workflows/release\\.yml@refs/heads/main'
    );
    assert.deepEqual(policy.permissions, { contents: 'write' });
  });

  void it('workflows use one pinned Octo STS action and the service domain', () => {
    const uses = readdirSync(WORKFLOWS)
      .filter((file) => /\.ya?ml$/.test(file))
      .flatMap((file) =>
        Object.values(
          parse(readFileSync(join(WORKFLOWS, file), 'utf8')).jobs ?? {}
        )
          .flatMap((job) => job.steps ?? [])
          .filter((step) => step.uses?.startsWith('octo-sts/action@'))
          .map((step) => ({ file, step }))
      );
    assert.ok(uses.length > 0, 'some workflow uses octo-sts/action');
    for (const { file, step } of uses) {
      assert.match(
        step.uses,
        /^octo-sts\/action@[0-9a-f]{40}$/,
        `${file} pins the action by SHA`
      );
      assert.equal(
        step.with?.domain,
        STS_DOMAIN,
        `${file} names the service's domain`
      );
      const identity = step.with?.identity;
      assert.ok(
        policies().some(
          ({ file: policy }) => policy === `${identity}.sts.yaml`
        ),
        `${file} asks for an identity with a policy: ${identity}`
      );
    }
  });

  void it('leaves updates of the action that receives the tokens to a person', () => {
    const { packageRules } = JSON.parse(
      readFileSync(join(ROOT, '.github/renovate.json'), 'utf8')
    );
    // Renovate applies the rules in order, so a later one could undo this.
    const last = packageRules.at(-1);
    assert.deepEqual(last.matchPackageNames, ['octo-sts/action']);
    assert.equal(last.automerge, false);
    assert.equal(last.groupName, 'octo-sts');
  });
});
