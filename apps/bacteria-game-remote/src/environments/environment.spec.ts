import { WORKSPACE_VERSION } from '@wolsok/utils-version';
import { environment as development } from './environment';
import { environment as e2e } from './environment.e2e';
import { environment as emulator } from './environment.emulator';
import { environment as production } from './environment.prod';

describe('error reports', () => {
  it('start only on the live site', () => {
    expect(production.sentry).toEqual({
      dsn: expect.stringMatching(
        /^https:\/\/\w+@o1384048\.ingest\.us\.sentry\.io\/\d+$/
      ),
      environment: 'production',
    });
    for (const environment of [development, emulator, e2e]) {
      expect(environment.sentry).toBeUndefined();
    }
  });
});

describe('the environments', () => {
  // The version changes with every release; in a file the lazy routes
  // import, it renamed their chunks every time (#3342). startErrorReports
  // adds the release in the lazy Sentry chunk (#3380).
  it('hold no release', () => {
    for (const environment of [production, development, emulator, e2e]) {
      expect(JSON.stringify(environment)).not.toContain(WORKSPACE_VERSION);
    }
  });
});
