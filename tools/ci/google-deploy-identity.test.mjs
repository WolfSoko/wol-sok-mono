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
      "assertion.repository_id == '428965855' && assertion.environment == 'aws-cdk'"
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

  void it('holds nothing of the release push, which takes its token from Octo STS', () => {
    const commands = setupSteps().map((step) => step.run.join(' '));
    for (const gone of [
      'github-release',
      'kms',
      'nx-protected',
      'environment_ref',
    ]) {
      assert.deepEqual(
        commands.filter((command) => command.includes(gone)),
        [],
        `a step still names ${gone}`
      );
    }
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
