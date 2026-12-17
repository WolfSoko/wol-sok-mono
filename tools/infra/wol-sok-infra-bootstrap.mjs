// Creates the Google Cloud project `wol-sok-infra`, which runs the Octo STS
// token service (docs/specs/2026-12-16-octo-sts-token-service-design.md), and
// the bucket that holds its Terraform state. Run once by the owner; everything
// after it is Terraform in infra/wol-sok-infra.
//
//   GCLOUD=<path to gcloud> node tools/infra/wol-sok-infra-bootstrap.mjs [--dry-run]
//
// The signed-in account needs to create projects and to use the billing
// account. Runs again without change: an existing project or bucket is kept,
// and linking billing, enabling the API and versioning are idempotent.

import { parseArgs } from 'node:util';

import { runSteps } from './gcloud-steps.mjs';

export const PROJECT = 'wol-sok-infra';
export const BILLING_ACCOUNT = '0191D8-F000EC-6E8014';
export const STATE_BUCKET = 'wol-sok-infra-tfstate';
const REGION = 'europe-west1';

export function bootstrapSteps() {
  const bucket = `gs://${STATE_BUCKET}`;
  const project = `--project=${PROJECT}`;
  return [
    {
      exists: ['projects', 'describe', PROJECT],
      run: ['projects', 'create', PROJECT],
    },
    {
      run: [
        'billing',
        'projects',
        'link',
        PROJECT,
        `--billing-account=${BILLING_ACCOUNT}`,
      ],
    },
    // The state bucket's API, and the two Terraform needs before it can
    // read the project or enable the others.
    {
      run: [
        'services',
        'enable',
        'storage.googleapis.com',
        'cloudresourcemanager.googleapis.com',
        'serviceusage.googleapis.com',
        project,
      ],
    },
    {
      exists: ['storage', 'buckets', 'describe', bucket],
      run: [
        'storage',
        'buckets',
        'create',
        bucket,
        project,
        `--location=${REGION}`,
        '--uniform-bucket-level-access',
        '--public-access-prevention',
      ],
    },
    { run: ['storage', 'buckets', 'update', bucket, '--versioning'] },
  ];
}

if (import.meta.filename === process.argv[1]) {
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean' } } });
  try {
    runSteps(bootstrapSteps(), { dryRun: values['dry-run'] });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
