import { WORKSPACE_VERSION } from '@wolsok/utils-version';
import { environment as development } from './environment';
import { environment as production } from './environment.prod';
import { version } from './version';

describe('error reports', () => {
  it('go to the Sentry project angular-examples from production only', () => {
    expect(production.sentry).toEqual({
      dsn: 'https://d7eab9a5f3484e48b3cf9c110533dcbe@o1384048.ingest.sentry.io/6702682',
      environment: 'production',
    });
    expect(development.sentry).toBeUndefined();
  });
});

describe('the environments', () => {
  // The version changes with every release; in a file many modules import,
  // it renamed their chunks every time. startErrorReports adds the release
  // in the lazy Sentry chunk, the footer injects APP_VERSION (#3380).
  it('hold neither the version nor a release', () => {
    for (const environment of [production, development]) {
      const content = JSON.stringify(environment);
      expect(content).not.toContain(WORKSPACE_VERSION);
      expect(content).not.toContain(version);
      expect(content).not.toContain('angular-examples@');
    }
  });
});
