import { createCdkApp, EU_CENTRAL_1, wolsokEnv } from '@wolsok/infra-cdk-app';
import { SpaStack } from '@wolsok/spa-cdk-stack';
import { RemovalPolicy } from 'aws-cdk-lib';

const app = createCdkApp('FourierAnalysis');

const stackName = 'FourierAnalysis';
new SpaStack(app, stackName, {
  env: wolsokEnv(EU_CENTRAL_1),
  buildOutputPath: 'dist/apps/fourier-analysis-remote',
  domainName: 'fourier-analysis.wolsok.de',
  bucketRemovalPolicy: RemovalPolicy.DESTROY,
  extraAllowedOrigins: ['https://angularexamples.wolsok.de'],
  // The import map keeps its name across releases.
  noCacheFiles: ['remoteEntry.json'],
});
