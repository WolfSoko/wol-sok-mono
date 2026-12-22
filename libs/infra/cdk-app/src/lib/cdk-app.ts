import { App, Environment, Tags } from 'aws-cdk-lib';
import { envOrDie } from './env-or-die';

/** The AWS account every stack of the workspace deploys to. */
export const WOLSOK_AWS_ACCOUNT = '088632064895';

/** Frankfurt, where the SPA stacks and the IAM stack live. */
export const EU_CENTRAL_1 = 'eu-central-1';

/** N. Virginia, where the Firebase domain stacks live. */
export const US_EAST_1 = 'us-east-1';

export type WolsokRegion = typeof EU_CENTRAL_1 | typeof US_EAST_1;

/** The `env` of a stack in the workspace account and `region`. */
export function wolsokEnv(region: WolsokRegion): Required<Environment> {
  return { account: WOLSOK_AWS_ACCOUNT, region };
}

/** The deploy executor passes the release being deployed in this variable. */
const RELEASE_VERSION = 'RELEASE_VERSION';

/**
 * The CDK app of one deployable, with the tags every resource of it carries:
 * `app` (its name) and `version` (the release from `RELEASE_VERSION`, without
 * which the process exits). The tags are aspects applied at synth, so they
 * reach every stack added to the app afterwards.
 */
export function createCdkApp(name: string): App {
  const app = new App();
  const tags = Tags.of(app);
  tags.add('app', name);
  tags.add('version', envOrDie(RELEASE_VERSION));
  return app;
}
