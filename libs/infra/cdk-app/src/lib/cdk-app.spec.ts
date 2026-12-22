import { Stack } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { CfnTopic } from 'aws-cdk-lib/aws-sns';
import {
  createCdkApp,
  EU_CENTRAL_1,
  US_EAST_1,
  WOLSOK_AWS_ACCOUNT,
  wolsokEnv,
} from './cdk-app';

describe('wolsokEnv', () => {
  it('places a stack in the workspace account and the given region', () => {
    expect(wolsokEnv(EU_CENTRAL_1)).toEqual({
      account: WOLSOK_AWS_ACCOUNT,
      region: 'eu-central-1',
    });
    expect(wolsokEnv(US_EAST_1)).toEqual({
      account: WOLSOK_AWS_ACCOUNT,
      region: 'us-east-1',
    });
  });
});

describe('createCdkApp', () => {
  const previousVersion = process.env['RELEASE_VERSION'];

  afterEach(() => {
    if (previousVersion === undefined) {
      delete process.env['RELEASE_VERSION'];
    } else {
      process.env['RELEASE_VERSION'] = previousVersion;
    }
    jest.restoreAllMocks();
  });

  it('tags every resource with the app name and the release version', () => {
    process.env['RELEASE_VERSION'] = '1.2.3';
    const app = createCdkApp('SpecApp');
    const stack = new Stack(app, 'SpecStack');
    new CfnTopic(stack, 'Topic');

    Template.fromStack(stack).hasResourceProperties('AWS::SNS::Topic', {
      Tags: [
        { Key: 'app', Value: 'SpecApp' },
        { Key: 'version', Value: '1.2.3' },
      ],
    });
  });

  it('exits when the release version is missing', () => {
    delete process.env['RELEASE_VERSION'];
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => createCdkApp('SpecApp')).toThrow('exit');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
