import { createCdkApp, EU_CENTRAL_1, wolsokEnv } from '@wolsok/infra-cdk-app';
import { SpaStack } from '@wolsok/spa-cdk-stack';
import { RemovalPolicy } from 'aws-cdk-lib';

const app = createCdkApp('ShaderExamples');

const stackName = 'ShaderExamples';
new SpaStack(app, stackName, {
  env: wolsokEnv(EU_CENTRAL_1),
  buildOutputPath: 'dist/apps/shader-examples-remote',
  domainName: 'shader-examples.wolsok.de',
  bucketRemovalPolicy: RemovalPolicy.DESTROY,
  extraAllowedOrigins: ['https://angularexamples.wolsok.de'],
  // The import map keeps its name across releases.
  noCacheFiles: ['remoteEntry.json'],
});
