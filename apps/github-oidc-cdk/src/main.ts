import { createCdkApp, EU_CENTRAL_1, wolsokEnv } from '@wolsok/infra-cdk-app';
import { Stack } from 'aws-cdk-lib';
import { addGithubDeployRole } from './github-deploy-role';

const app = createCdkApp('GithubOidc');

// IAM is global; the region only says where CloudFormation keeps the stack.
const stack = new Stack(app, 'GithubOidc', {
  env: wolsokEnv(EU_CENTRAL_1),
});

// `deploy.yml` names this role's ARN (#3473).
addGithubDeployRole(stack, {
  repository: 'WolfSoko/wol-sok-mono',
  environment: 'aws-cdk',
  roleName: 'wol-sok-mono-deploy',
});
