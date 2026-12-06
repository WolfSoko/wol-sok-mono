import { P5_VERSION } from '@wolsok/utils-p5-translations';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The translation cache key the apps fill before p5 loads names the p5
// version (#3306): after a p5 upgrade the key must follow, or p5 downloads
// its translations again. p5's `exports` hide its package.json, and Jest
// cannot load its ES module build, so the spec reads the file beside the
// resolved entry (`dist/app.js`).
const INSTALLED_P5 = join(dirname(require.resolve('p5')), '../package.json');

describe('P5_VERSION', () => {
  it('is the version of the installed p5', () => {
    const { version } = JSON.parse(readFileSync(INSTALLED_P5, 'utf8')) as {
      version: string;
    };

    expect(P5_VERSION).toBe(version);
  });
});
