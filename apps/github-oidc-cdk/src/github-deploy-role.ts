import { Stack } from 'aws-cdk-lib';
import {
  OidcProviderNative,
  PolicyStatement,
  Role,
  WebIdentityPrincipal,
} from 'aws-cdk-lib/aws-iam';

const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com';
const STS_AUDIENCE = 'sts.amazonaws.com';
/** The qualifier `cdk bootstrap` gives its roles unless told otherwise. */
const CDK_BOOTSTRAP_QUALIFIER = 'hnb659fds';

export interface GithubDeployRoleProps {
  /** `owner/name` of the repository whose workflows may take the role. */
  readonly repository: string;
  /** The GitHub environment the deploy job runs in. */
  readonly environment: string;
  /** The IAM name of the role, which the workflow names in its ARN. */
  readonly roleName: string;
}

/**
 * Lets GitHub Actions deploy the CDK stacks without a stored AWS key: a job of
 * `repository` running in `environment` exchanges its OIDC token for this
 * role, which may do nothing but assume the CDK bootstrap roles (deploy, file
 * publishing, lookup) that `cdk deploy` itself uses.
 */
export function addGithubDeployRole(
  stack: Stack,
  props: GithubDeployRoleProps
): Role {
  const provider = new OidcProviderNative(stack, 'GithubActionsProvider', {
    url: GITHUB_ISSUER,
    clientIds: [STS_AUDIENCE],
  });

  const role = new Role(stack, 'GithubDeployRole', {
    roleName: props.roleName,
    description: `GitHub Actions deploys of ${props.repository} (environment ${props.environment})`,
    assumedBy: new WebIdentityPrincipal(provider.oidcProviderArn, {
      StringEquals: {
        'token.actions.githubusercontent.com:aud': STS_AUDIENCE,
        'token.actions.githubusercontent.com:sub': `repo:${props.repository}:environment:${props.environment}`,
      },
    }),
  });

  role.addToPolicy(
    new PolicyStatement({
      actions: ['sts:AssumeRole', 'sts:TagSession'],
      resources: [
        stack.formatArn({
          service: 'iam',
          region: '',
          resource: 'role',
          resourceName: `cdk-${CDK_BOOTSTRAP_QUALIFIER}-*`,
        }),
      ],
    })
  );

  return role;
}
