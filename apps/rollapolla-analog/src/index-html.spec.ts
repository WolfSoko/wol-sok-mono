import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `index.html` is the template Analog renders every page into on the
 * server, so what its head holds is in the HTML of every page before any
 * script of the app runs.
 */
const html = readFileSync(join(__dirname, '../index.html'), 'utf8');
const head = new DOMParser().parseFromString(html, 'text/html').head;

/** Ezoic's consent window (Gatekeeper), its two scripts in their order. */
const GATEKEEPER_SCRIPTS = [
  'https://cmp.gatekeeperconsent.com/min.js',
  'https://the.gatekeeperconsent.com/cmp.min.js',
];

/** The scripts of the head, structured data aside. */
function headScripts(): HTMLScriptElement[] {
  return [...head.querySelectorAll('script')].filter(
    (script) => script.type !== 'application/ld+json'
  );
}

describe('index.html', () => {
  it("loads Ezoic's Gatekeeper first, then Ezoic's header script and its queue", () => {
    expect(
      headScripts().map((script) => script.getAttribute('src') ?? 'inline')
    ).toEqual([
      ...GATEKEEPER_SCRIPTS,
      'https://www.ezojs.com/ezoic/sa.min.js',
      'inline',
    ]);
  });

  it('puts the scripts before every other tag of the head but the charset', () => {
    const [first] = headScripts();
    const before = [...head.children].slice(
      0,
      [...head.children].indexOf(first)
    );

    expect(before.map((element) => element.outerHTML)).toEqual([
      '<meta charset="utf-8">',
    ]);
  });

  it("keeps the CMP scripts synchronous and away from Cloudflare's Rocket Loader", () => {
    const gatekeeper = headScripts().filter((script) =>
      GATEKEEPER_SCRIPTS.includes(script.src)
    );

    expect(gatekeeper).toHaveLength(2);
    for (const script of gatekeeper) {
      expect(script.dataset['cfasync']).toBe('false');
      expect(script.hasAttribute('async')).toBe(false);
      expect(script.hasAttribute('defer')).toBe(false);
    }
  });

  it("sets up Ezoic's command queue before anything pushes to it", () => {
    const queue = headScripts().find((script) => !script.src)?.textContent;

    expect(queue).toContain('window.ezstandalone = window.ezstandalone || {};');
    expect(queue).toContain('ezstandalone.cmd = ezstandalone.cmd || [];');
  });

  it('loads neither Ezoic analytics nor AdSense', () => {
    expect(html).not.toMatch(
      /ezoicanalytics|adsbygoogle|googlesyndication|google-adsense-account/
    );
  });
});
