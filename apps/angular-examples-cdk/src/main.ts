import { createCdkApp, EU_CENTRAL_1, wolsokEnv } from '@wolsok/infra-cdk-app';
import { SpaStack } from '@wolsok/spa-cdk-stack';
import { WORKSPACE_VERSION } from '@wolsok/utils-version';
import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import { CacheControl, Source } from 'aws-cdk-lib/aws-s3-deployment';

const app = createCdkApp('AngularExamples');

const stackName = 'AngularExamples';
const stack = new SpaStack(app, stackName, {
  env: wolsokEnv(EU_CENTRAL_1),
  // The CDK executors run from the workspace root.
  buildOutputPath: 'dist/apps/angular-examples',
  domainName: 'angularexamples.wolsok.de',
  bucketRemovalPolicy: RemovalPolicy.DESTROY,
  // Federation files keep their names across releases but point at hashed
  // bundles, so a cached copy pins the old bundles. remoteEntry.json is the
  // shell's own import map, the manifests list the remotes.
  noCacheFiles: ['remoteEntry.json', 'assets/federation.manifest*.json'],
  cacheOverrides: [
    {
      files: ['fib-wasm/optimized.wasm', 'tinybvh/tinybvh.wasm'],
      cacheControl: CacheControl.maxAge(Duration.days(1)),
      contentType: 'application/wasm',
    },
  ],
});
stack.spa.addExtraAssets(
  [Source.jsonData('version.json', WORKSPACE_VERSION)],
  CacheControl.noCache()
);
