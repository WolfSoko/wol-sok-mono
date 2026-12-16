// The Google side of the keyless Firebase deploys (#3473): GitHub Actions jobs
// of this repo in the `aws-cdk` environment exchange their OIDC token, through
// the Workload Identity pool `github` of `bacteria-wars`, for the service
// account `github-deploy`, which holds only the roles the Firebase CLI needs
// for what `deploy.yml` deploys. It replaces the owner's `firebase login:ci`
// token (FIREBASE_TOKEN), which could do anything the owner's account can.
// The same jobs also take `play-publisher`, the account Play Console lets
// release the Android app, in place of its JSON key (PLAY_SERVICE_ACCOUNT_JSON).
// And release.yml's version job, in `nx-protected` on `main` only, takes
// `github-release`, which may only sign with the release app's key in Cloud
// KMS (tools/ci/release-app-token.mjs), in place of the key in GitHub.
//
//   node tools/ci/google-deploy-identity.mjs [--dry-run]
//
// Runs `gcloud` as the signed-in account, which needs owner rights in every
// project below. Idempotent: a resource that exists is kept, a binding that
// exists is added again without change. The app's key goes into KMS once,
// by hand (it never passes through this script):
//
//   gcloud kms import-jobs create release-app-import --keyring=github \
//     --location=global --import-method=rsa-oaep-3072-sha256-aes-256 \
//     --protection-level=software --project=bacteria-wars
//   openssl pkcs8 -topk8 -nocrypt -outform DER -in <app>.private-key.pem -out key.der
//   gcloud kms keys versions import --import-job=release-app-import \
//     --keyring=github --location=global --key=release-app \
//     --algorithm=rsa-sign-pkcs1-2048-sha256 --target-key-file=key.der \
//     --project=bacteria-wars
//
// then the new version's name goes into RELEASE_KEY_VERSION and release.yml.
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

export const HOST_PROJECT = 'bacteria-wars';
export const HOST_PROJECT_NUMBER = '156895060649';
export const POOL = 'github';
export const PROVIDER = 'wol-sok-mono';
export const SERVICE_ACCOUNT = `github-deploy@${HOST_PROJECT}.iam.gserviceaccount.com`;
/**
 * Play Console's user for the Android deploy (apps/bacteria-wars-android/
 * README.md); its rights live in Play Console, not in Google Cloud.
 */
export const PLAY_SERVICE_ACCOUNT = `play-publisher@${HOST_PROJECT}.iam.gserviceaccount.com`;
/** The service accounts deploy.yml's jobs may take. */
export const DEPLOY_SERVICE_ACCOUNTS = [SERVICE_ACCOUNT, PLAY_SERVICE_ACCOUNT];
/** `gh api repos/WolfSoko/wol-sok-mono -q .id`: survives no rename trick. */
export const REPOSITORY_ID = '428965855';
export const REPOSITORY = 'WolfSoko/wol-sok-mono';
/** The environment every leg of deploy.yml's job runs in. */
export const ENVIRONMENT = 'aws-cdk';
/**
 * release.yml's version job: its environment also admits the merge queue's
 * branches, which hold code not yet on main, so the release identity asks
 * for main too.
 */
export const RELEASE_ENVIRONMENT = 'nx-protected';
export const RELEASE_REF = 'refs/heads/main';
export const RELEASE_SERVICE_ACCOUNT = `github-release@${HOST_PROJECT}.iam.gserviceaccount.com`;
const KMS_LOCATION = 'global';
const KEY_RING = 'github';
const RELEASE_KEY = 'release-app';
export const RELEASE_KEY_NAME = `projects/${HOST_PROJECT}/locations/${KMS_LOCATION}/keyRings/${KEY_RING}/cryptoKeys/${RELEASE_KEY}`;
/** The imported version of the release app's key that release.yml signs with. */
export const RELEASE_KEY_VERSION = `${RELEASE_KEY_NAME}/cryptoKeyVersions/1`;

const POOL_NAME = `projects/${HOST_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}`;
export const PROVIDER_NAME = `${POOL_NAME}/providers/${PROVIDER}`;
const DEPLOY_SUBJECT = `repo:${REPOSITORY}:environment:${ENVIRONMENT}`;
const ATTRIBUTE_MAPPING = [
  'google.subject=assertion.sub',
  'attribute.repository_id=assertion.repository_id',
  'attribute.environment=assertion.environment',
  "attribute.environment_ref=assertion.environment + '@' + assertion.ref",
].join(',');
const RELEASE_PRINCIPALS = `principalSet://iam.googleapis.com/${POOL_NAME}/attribute.environment_ref/${RELEASE_ENVIRONMENT}@${RELEASE_REF}`;

/** What `firebase deploy` touches, per part of a Firebase config. */
const PART_ROLES = {
  hosting: ['roles/firebasehosting.admin'],
  rules: ['roles/firebaserules.admin'],
  indexes: ['roles/datastore.indexAdmin'],
  database: ['roles/firebasedatabase.admin'],
  // Cloud Functions Admin also sets the invoker of the public HTTP functions
  // on their Cloud Run services; Artifact Registry Admin lets the CLI set the
  // cleanup policy of `gcf-artifacts`; the secrets are read, never written.
  functions: [
    'roles/cloudfunctions.admin',
    'roles/artifactregistry.admin',
    'roles/secretmanager.viewer',
  ],
  schedules: ['roles/cloudscheduler.admin'],
};
/**
 * The CLI reads the project and its IAM policy, and checks each API it needs
 * is enabled, which takes `serviceusage.services.use`.
 */
const BASE_ROLES = [
  'roles/firebase.viewer',
  'roles/serviceusage.serviceUsageConsumer',
];

/**
 * The service accounts a functions deploy must act as: the 2nd-gen functions
 * run as the default compute one, and the CLI also checks the App Engine
 * default one before every functions deploy.
 */
export function runtimeServiceAccounts(project) {
  if (!project.parts.includes('functions')) return [];
  return [
    `${project.number}-compute@developer.gserviceaccount.com`,
    `${project.id}@appspot.gserviceaccount.com`,
  ];
}

/** The Firebase projects deploy.yml deploys, with what each deploy holds. */
export const PROJECTS = [
  {
    id: 'bacteria-wars',
    number: '156895060649',
    parts: [
      'hosting',
      'rules',
      'indexes',
      'database',
      'functions',
      'schedules',
    ],
  },
  {
    id: 'pacetrainer-ef5b4',
    number: '993445768383',
    parts: ['hosting', 'functions'],
  },
  {
    id: 'rollapolla-v1',
    number: '368144624370',
    parts: ['hosting', 'rules', 'indexes', 'functions'],
  },
  { id: 'angularexamples-b69f4', number: '311456846239', parts: ['rules'] },
];

/** The roles `github-deploy` gets in `project`. */
export function projectRoles(project) {
  return [...BASE_ROLES, ...project.parts.flatMap((part) => PART_ROLES[part])];
}

/**
 * The `gcloud` calls, in order. `exists` is the describe call that makes a
 * create call a no-op when it succeeds.
 */
export function setupSteps() {
  const host = ['--project', HOST_PROJECT];
  const steps = [
    {
      run: [
        'services',
        'enable',
        'iamcredentials.googleapis.com',
        'sts.googleapis.com',
        'cloudkms.googleapis.com',
        ...host,
      ],
    },
    {
      exists: [
        'iam',
        'workload-identity-pools',
        'describe',
        POOL,
        '--location=global',
        ...host,
      ],
      run: [
        'iam',
        'workload-identity-pools',
        'create',
        POOL,
        '--location=global',
        '--display-name=GitHub Actions',
        ...host,
      ],
    },
    {
      exists: [
        'iam',
        'workload-identity-pools',
        'providers',
        'describe',
        PROVIDER,
        `--workload-identity-pool=${POOL}`,
        '--location=global',
        ...host,
      ],
      run: [
        'iam',
        'workload-identity-pools',
        'providers',
        'create-oidc',
        PROVIDER,
        `--workload-identity-pool=${POOL}`,
        '--location=global',
        '--issuer-uri=https://token.actions.githubusercontent.com',
        `--attribute-mapping=${ATTRIBUTE_MAPPING}`,
        `--attribute-condition=${providerCondition()}`,
        ...host,
      ],
    },
    // A provider made before the release identity: bring both up to date.
    {
      run: [
        'iam',
        'workload-identity-pools',
        'providers',
        'update-oidc',
        PROVIDER,
        `--workload-identity-pool=${POOL}`,
        '--location=global',
        `--attribute-mapping=${ATTRIBUTE_MAPPING}`,
        `--attribute-condition=${providerCondition()}`,
        ...host,
      ],
    },
    {
      exists: ['iam', 'service-accounts', 'describe', SERVICE_ACCOUNT, ...host],
      run: [
        'iam',
        'service-accounts',
        'create',
        SERVICE_ACCOUNT.split('@')[0],
        '--display-name=GitHub Actions Firebase deploys',
        ...host,
      ],
    },
    ...DEPLOY_SERVICE_ACCOUNTS.map((account) => ({
      run: [
        'iam',
        'service-accounts',
        'add-iam-policy-binding',
        account,
        `--member=principal://iam.googleapis.com/${POOL_NAME}/subject/${DEPLOY_SUBJECT}`,
        '--role=roles/iam.workloadIdentityUser',
        ...host,
      ],
    })),
    ...releaseSteps(host),
  ];
  for (const project of PROJECTS) {
    for (const role of projectRoles(project)) {
      steps.push({
        run: [
          'projects',
          'add-iam-policy-binding',
          project.id,
          `--member=serviceAccount:${SERVICE_ACCOUNT}`,
          `--role=${role}`,
          '--condition=None',
          '--quiet',
        ],
      });
    }
    for (const runtime of runtimeServiceAccounts(project)) {
      steps.push({
        run: [
          'iam',
          'service-accounts',
          'add-iam-policy-binding',
          runtime,
          `--member=serviceAccount:${SERVICE_ACCOUNT}`,
          '--role=roles/iam.serviceAccountUser',
          '--project',
          project.id,
        ],
      });
    }
  }
  return steps;
}

/**
 * The release app's key in KMS, sign only and imported, and the account that
 * may sign with it, taken only by the version job on main.
 */
function releaseSteps(host) {
  const keyRing = [`--keyring=${KEY_RING}`, `--location=${KMS_LOCATION}`];
  return [
    {
      exists: [
        'kms',
        'keyrings',
        'describe',
        KEY_RING,
        `--location=${KMS_LOCATION}`,
        ...host,
      ],
      run: [
        'kms',
        'keyrings',
        'create',
        KEY_RING,
        `--location=${KMS_LOCATION}`,
        ...host,
      ],
    },
    {
      exists: ['kms', 'keys', 'describe', RELEASE_KEY, ...keyRing, ...host],
      run: [
        'kms',
        'keys',
        'create',
        RELEASE_KEY,
        ...keyRing,
        '--purpose=asymmetric-signing',
        '--default-algorithm=rsa-sign-pkcs1-2048-sha256',
        '--protection-level=software',
        '--import-only',
        '--skip-initial-version-creation',
        ...host,
      ],
    },
    {
      exists: [
        'iam',
        'service-accounts',
        'describe',
        RELEASE_SERVICE_ACCOUNT,
        ...host,
      ],
      run: [
        'iam',
        'service-accounts',
        'create',
        RELEASE_SERVICE_ACCOUNT.split('@')[0],
        '--display-name=GitHub Actions release app signer',
        ...host,
      ],
    },
    {
      run: [
        'kms',
        'keys',
        'add-iam-policy-binding',
        RELEASE_KEY,
        ...keyRing,
        `--member=serviceAccount:${RELEASE_SERVICE_ACCOUNT}`,
        '--role=roles/cloudkms.signer',
        ...host,
      ],
    },
    {
      run: [
        'iam',
        'service-accounts',
        'add-iam-policy-binding',
        RELEASE_SERVICE_ACCOUNT,
        `--member=${RELEASE_PRINCIPALS}`,
        '--role=roles/iam.workloadIdentityUser',
        ...host,
      ],
    },
  ];
}

/** Only tokens of this repo's deploy and release environments pass the provider. */
export function providerCondition() {
  return `assertion.repository_id == '${REPOSITORY_ID}' && assertion.environment in ['${ENVIRONMENT}', '${RELEASE_ENVIRONMENT}']`;
}

// On Windows `gcloud` is a `.cmd` file, which only runs through cmd.exe; the
// quotes keep the condition's `&&` and the display names' spaces one argument.
const ON_WINDOWS = process.platform === 'win32';

function gcloud(args, { quiet = false } = {}) {
  const command = process.env['GCLOUD'] ?? 'gcloud';
  const quoted = ON_WINDOWS
    ? args.map((arg) => `"${arg.replaceAll('"', '""')}"`)
    : args;
  return execFileSync(ON_WINDOWS ? `"${command}"` : command, quoted, {
    stdio: quiet ? 'ignore' : 'inherit',
    shell: ON_WINDOWS,
  });
}

function main() {
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean' } } });
  for (const step of setupSteps()) {
    if (values['dry-run']) {
      console.log(`gcloud ${step.run.join(' ')}`);
      continue;
    }
    if (step.exists) {
      try {
        gcloud(step.exists, { quiet: true });
        console.log(`exists: ${step.exists.slice(0, 4).join(' ')}`);
        continue;
      } catch {
        // Missing: create it below.
      }
    }
    gcloud([...step.run, '--format=none']);
  }
}

if (import.meta.filename === process.argv[1]) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
