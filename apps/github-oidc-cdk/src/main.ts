import { envOrDie } from '@wolsok/spa-cdk-stack';
import { App, Stack, Tags } from 'aws-cdk-lib';
import { addGithubDeployRole } from './github-deploy-role';

const app = new App();

// IAM is global; the region only says where CloudFormation keeps the stack.
const stack = new Stack(app, 'GithubOidc', {
  env: {
    region: 'eu-central-1',
    account: '088632064895',
  },
});

// `deploy.yml` names this role's ARN (#3473).
addGithubDeployRole(stack, {
  repository: 'WolfSoko/wol-sok-mono',
  environment: 'aws-cdk',
  roleName: 'wol-sok-mono-deploy',
});

const tags: Tags = Tags.of(app);
tags.add('app', 'GithubOidc');
tags.add('version', envOrDie('RELEASE_VERSION'));
