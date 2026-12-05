import { WORKSPACE_VERSION } from '@wolsok/utils-version';
import { errorReports } from './release';

describe('errorReports', () => {
  it('adds the release the release workflow creates', () => {
    expect(
      errorReports({ dsn: 'https://key@example.test/1', environment: 'prod' })
    ).toEqual({
      dsn: 'https://key@example.test/1',
      environment: 'prod',
      release: `bacteria-wars@v${WORKSPACE_VERSION}`,
    });
  });

  it('starts nothing where the environment has no error reports', () => {
    expect(errorReports(undefined)).toBeUndefined();
  });
});
