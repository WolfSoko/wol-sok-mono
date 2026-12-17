import { App, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { addGithubDeployRole } from './github-deploy-role';

describe('addGithubDeployRole', () => {
  const stack = new Stack(new App(), 'GithubOidcSpec', {
    env: { region: 'eu-central-1', account: '123456789012' },
  });
  addGithubDeployRole(stack, {
    repository: 'owner/repo',
    environment: 'aws-cdk',
    roleName: 'repo-deploy',
  });
  const template = Template.fromStack(stack);

  it('registers GitHub Actions as the OIDC provider for STS', () => {
    template.hasResourceProperties('AWS::IAM::OIDCProvider', {
      Url: 'https://token.actions.githubusercontent.com',
      ClientIdList: ['sts.amazonaws.com'],
    });
  });

  it('trusts only jobs of the repository in the deploy environment', () => {
    const [role] = Object.values(
      template.findResources('AWS::IAM::Role')
    ) as Array<{ Properties: Record<string, unknown> }>;
    const trust = role.Properties['AssumeRolePolicyDocument'] as {
      Statement: Array<{ Action: string; Condition: unknown }>;
    };

    expect(role.Properties['RoleName']).toBe('repo-deploy');
    expect(trust.Statement).toHaveLength(1);
    expect(trust.Statement[0].Action).toBe('sts:AssumeRoleWithWebIdentity');
    // StringEquals, never StringLike: a wildcard subject would let any
    // branch, pull request or other environment take the role.
    expect(trust.Statement[0].Condition).toEqual({
      StringEquals: {
        'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
        'token.actions.githubusercontent.com:sub':
          'repo:owner/repo:environment:aws-cdk',
      },
    });
  });

  it('may only assume the CDK bootstrap roles', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: [
          {
            Effect: 'Allow',
            Action: ['sts:AssumeRole', 'sts:TagSession'],
            Resource: {
              'Fn::Join': [
                '',
                [
                  'arn:',
                  { Ref: 'AWS::Partition' },
                  ':iam::123456789012:role/cdk-hnb659fds-*',
                ],
              ],
            },
          },
        ],
      },
    });
    template.resourceCountIs('AWS::IAM::Policy', 1);
    template.resourcePropertiesCountIs(
      'AWS::IAM::Role',
      { ManagedPolicyArns: Match.anyValue() },
      0
    );
  });
});
