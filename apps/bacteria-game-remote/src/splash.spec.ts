import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SPLASH_ID } from '@wolsok/feat-shared-bacteria-engine/site';

/**
 * The loading splash is this site's (`index.html`); the game takes it down
 * after its intro and the admin area as it opens, both by the id the
 * engine's `/site` entry keeps (#3218).
 */
describe('the loading splash of the game site', () => {
  const page = readFileSync(join(__dirname, 'index.html'), 'utf8');

  it('carries the id the game and the admin take it down by', () => {
    expect(page).toContain(`id="${SPLASH_ID}"`);
    expect(page).toContain(`#${SPLASH_ID} {`);
  });
});
