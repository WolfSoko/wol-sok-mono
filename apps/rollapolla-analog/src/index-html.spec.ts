import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `index.html` is the template Analog renders every page into on the
 * server, so what its head holds is in the HTML of every page before any
 * script of the app runs.
 */
const html = readFileSync(join(__dirname, '../index.html'), 'utf8');
const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));

/** Each `<script>` of the head: its `src`, or `inline` for one without. */
function headScripts(): string[] {
  return [...head.matchAll(/<script\b([^>]*)>/g)]
    .map(([, attributes]) => attributes)
    .filter((attributes) => !attributes.includes('application/ld+json'))
    .map((attributes) => /\bsrc="([^"]+)"/.exec(attributes)?.[1] ?? 'inline');
}

describe('index.html', () => {
  it("loads Ezoic's Gatekeeper first, then Ezoic's header script and its queue", () => {
    expect(headScripts()).toEqual([
      'https://cmp.gatekeeperconsent.com/min.js',
      'https://the.gatekeeperconsent.com/cmp.min.js',
      'https://www.ezojs.com/ezoic/sa.min.js',
      'inline',
    ]);
  });

  it('puts the scripts before every other tag of the head but the charset', () => {
    const firstScript = head.indexOf('<script');
    const beforeScripts = head.slice(0, firstScript);
    expect(beforeScripts.match(/<(meta|link|title|base)\b/g)).toEqual([
      '<meta',
    ]);
    expect(beforeScripts).toContain('charset="utf-8"');
  });

  it("keeps the CMP scripts synchronous and away from Cloudflare's Rocket Loader", () => {
    const gatekeeper = [
      ...head.matchAll(/<script\b[^>]*gatekeeperconsent[^>]*>/g),
    ];
    expect(gatekeeper).toHaveLength(2);
    for (const [tag] of gatekeeper) {
      expect(tag).toContain('data-cfasync="false"');
      expect(tag).not.toMatch(/\b(async|defer)\b/);
    }
  });

  it("sets up Ezoic's command queue before anything pushes to it", () => {
    expect(head).toContain('window.ezstandalone = window.ezstandalone || {};');
    expect(head).toContain('ezstandalone.cmd = ezstandalone.cmd || [];');
  });

  it('loads neither Ezoic analytics nor AdSense', () => {
    expect(html).not.toMatch(
      /ezoicanalytics|adsbygoogle|googlesyndication|google-adsense-account/
    );
  });
});
