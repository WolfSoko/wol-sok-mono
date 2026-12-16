// Keeps the keyless Firebase deploy identity narrow (#3473).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  DEPLOY_SERVICE_ACCOUNTS,
  PLAY_SERVICE_ACCOUNT,
  PROJECTS,
  PROVIDER_NAME,
  RELEASE_KEY_NAME,
  RELEASE_KEY_VERSION,
  RELEASE_SERVICE_ACCOUNT,
  SERVICE_ACCOUNT,
  projectRoles,
  providerCondition,
  setupSteps,
} from './google-deploy-identity.mjs';

const ROOT = join(dirname(import.meta.filename), '../..');

void describe('the Google deploy identity', () => {
  void it('lets only tokens of this repo in the deploy environment through', () => {
    assert.equal(
      providerCondition(),
      "assertion.repository_id == '428965855' && assertion.environment in ['aws-cdk', 'nx-protected']"
    );
  });

  void it('lets only the deploy environment take the deploy accounts', () => {
    const bindings = setupSteps()
      .map((step) => step.run)
      .filter((run) => run.includes('--role=roles/iam.workloadIdentityUser'))
      .filter((run) => DEPLOY_SERVICE_ACCOUNTS.includes(run[3]));
    assert.deepEqual(
      bindings.map((run) => run[3]),
      DEPLOY_SERVICE_ACCOUNTS
    );
    for (const run of bindings) {
      assert.ok(
        run.some((arg) =>
          arg.endsWith(
            '/subject/repo:WolfSoko/wol-sok-mono:environment:aws-cdk'
          )
        )
      );
    }
  });

  void it('lets only the version job on main take the release signer', () => {
    const bindings = setupSteps()
      .map((step) => step.run)
      .filter(
        (run) =>
          run.includes('--role=roles/iam.workloadIdentityUser') &&
          run[3] === RELEASE_SERVICE_ACCOUNT
      );
    assert.equal(bindings.length, 1);
    assert.ok(
      bindings[0].some((arg) =>
        arg.endsWith('/attribute.environment_ref/nx-protected@refs/heads/main')
      )
    );
  });

  void it('lets the release signer only sign, with the release key only', () => {
    const grants = setupSteps()
      .map((step) => step.run)
      .filter((run) =>
        run.includes(`--member=serviceAccount:${RELEASE_SERVICE_ACCOUNT}`)
      );
    assert.equal(grants.length, 1);
    assert.deepEqual(grants[0].slice(0, 4), [
      'kms',
      'keys',
      'add-iam-policy-binding',
      'release-app',
    ]);
    assert.ok(grants[0].includes('--role=roles/cloudkms.signer'));
    const key = setupSteps().find(
      (step) => step.run.includes('create') && step.run.includes('release-app')
    );
    assert.ok(key.run.includes('--import-only'));
    assert.ok(key.run.includes('--purpose=asymmetric-signing'));
    assert.ok(
      RELEASE_KEY_VERSION.startsWith(`${RELEASE_KEY_NAME}/cryptoKeyVersions/`)
    );
  });

  void it('grants no basic role in any project', () => {
    for (const project of PROJECTS) {
      for (const role of projectRoles(project)) {
        assert.ok(
          !['roles/owner', 'roles/editor'].includes(role),
          `${project.id}: ${role}`
        );
      }
    }
  });

  void it('lets the functions projects deploy as their runtime service account', () => {
    const actAs = setupSteps()
      .map((step) => step.run)
      .filter((run) => run.includes('--role=roles/iam.serviceAccountUser'))
      .map((run) => run[3]);
    assert.deepEqual(
      actAs,
      PROJECTS.filter((project) => project.parts.includes('functions')).flatMap(
        (project) => [
          `${project.number}-compute@developer.gserviceaccount.com`,
          `${project.id}@appspot.gserviceaccount.com`,
        ]
      )
    );
  });

  void it('is the identity deploy.yml signs in with', () => {
    const workflow = readFileSync(
      join(ROOT, '.github/workflows/deploy.yml'),
      'utf8'
    );
    assert.ok(
      workflow.includes(`workload_identity_provider: ${PROVIDER_NAME}`)
    );
    assert.ok(workflow.includes(`service_account: ${SERVICE_ACCOUNT}`));
    assert.ok(!workflow.includes('FIREBASE_TOKEN'));
    assert.ok(workflow.includes(`service_account: ${PLAY_SERVICE_ACCOUNT}`));
    assert.ok(!workflow.includes('PLAY_SERVICE_ACCOUNT_JSON'));
    assert.ok(!workflow.includes('credentials_json'));
  });
});
