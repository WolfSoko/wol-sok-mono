import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BILLING_ACCOUNT,
  bootstrapSteps,
  PROJECT,
  STATE_BUCKET,
} from './wol-sok-infra-bootstrap.mjs';

void describe('wol-sok-infra bootstrap', () => {
  const commands = () => bootstrapSteps().map((step) => step.run.join(' '));

  void it('bootstrap creates the project, links billing and makes a versioned state bucket', () => {
    assert.equal(PROJECT, 'wol-sok-infra');
    assert.equal(BILLING_ACCOUNT, '0191D8-F000EC-6E8014');
    assert.equal(STATE_BUCKET, 'wol-sok-infra-tfstate');
    assert.deepEqual(commands(), [
      'projects create wol-sok-infra',
      'billing projects link wol-sok-infra --billing-account=0191D8-F000EC-6E8014',
      'services enable storage.googleapis.com cloudresourcemanager.googleapis.com serviceusage.googleapis.com --project=wol-sok-infra',
      'storage buckets create gs://wol-sok-infra-tfstate --project=wol-sok-infra --location=europe-west1 --uniform-bucket-level-access --public-access-prevention',
      'storage buckets update gs://wol-sok-infra-tfstate --versioning',
    ]);
  });

  void it('only the creating steps are skipped when their resource exists', () => {
    const [project, , , bucket] = bootstrapSteps();
    assert.deepEqual(project.exists, ['projects', 'describe', 'wol-sok-infra']);
    assert.deepEqual(bucket.exists, [
      'storage',
      'buckets',
      'describe',
      'gs://wol-sok-infra-tfstate',
    ]);
    const linking = bootstrapSteps().filter((step) => !step.exists);
    assert.equal(
      linking.length,
      3,
      'billing, API and versioning run every time'
    );
  });
});
