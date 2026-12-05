import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REGION } from '../config';
import { CACHE, SITEMAP_CACHE } from './public-site';

/**
 * Hosting sends `/replays` and `/replays/**` to `publicSite` (ADR 0011),
 * before the SPA's catch-all, with the cache the function sets. (The
 * remote's `sitemap.spec.ts` checks that robots.txt names the replays'
 * sitemap.)
 *
 * It serves the game's films from `/videos/` as the files they are, cached
 * for a week and readable from the showcase shell's origin. (The remote's
 * `service-worker.spec.ts` checks that the service worker leaves them to
 * the network.)
 */
const ROOT = join(__dirname, '../../../..');
const hosting = JSON.parse(
  readFileSync(join(ROOT, 'firebase.bacteria-game-remote.json'), 'utf8')
).hosting as {
  rewrites: Record<string, unknown>[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const SPA = { source: '**/!(*.*)', destination: '/index.html' };
const A_WEEK = 'public, max-age=604800';

/**
 * The headers the rules of a source set. Hosting applies every rule that
 * matches a path, in the config's order: a later one wins a header both set.
 */
function headersOf(source: string): { key: string; value: string }[] {
  return hosting.headers
    .filter((rule) => rule.source === source)
    .flatMap((rule) => rule.headers);
}

function cacheOf(source: string): string | undefined {
  return headersOf(source).find((header) => header.key === 'Cache-Control')
    ?.value;
}

const sources = hosting.headers.map((rule) => rule.source);

describe('publicSite behind Hosting', () => {
  it('takes /replays and below, before the SPA', () => {
    const toSite = { functionId: 'publicSite', region: REGION };
    expect(hosting.rewrites).toEqual([
      { source: '/replays', function: toSite },
      { source: '/replays/**', function: toSite },
      // The static account deletion page (#3386), served by Hosting itself.
      { source: '/delete-account', destination: '/delete-account.html' },
      SPA,
    ]);
  });

  it("sends the function's cache, after the catch-all no-cache", () => {
    expect(cacheOf('/replays')).toBe(CACHE);
    expect(cacheOf('/replays/**')).toBe(CACHE);
    expect(cacheOf('/replays/sitemap.xml')).toBe(SITEMAP_CACHE);
    expect(sources.indexOf('**')).toBeLessThan(sources.indexOf('/replays'));
    expect(sources.indexOf('/replays/**')).toBeLessThan(
      sources.indexOf('/replays/sitemap.xml')
    );
  });
});

describe("the game's films behind Hosting", () => {
  it('are cached for a week as the fonts are, after the catch-all no-cache', () => {
    // Their names carry no hash, so no longer: a film rendered anew reaches
    // every player within the week.
    expect(cacheOf('/videos/**')).toBe(A_WEEK);
    expect(cacheOf('/fonts/**')).toBe(A_WEEK);
    expect(sources.indexOf('**')).toBeLessThan(sources.indexOf('/videos/**'));
  });

  it('keep the CORS header of every file: the shell plays them from its own origin', () => {
    expect(headersOf('**')).toContainEqual({
      key: 'Access-Control-Allow-Origin',
      value: '*',
    });
    // Their own rule sets the cache alone, so it takes nothing back.
    expect(headersOf('/videos/**').map((header) => header.key)).toEqual([
      'Cache-Control',
    ]);
    expect(sources.filter((source) => source.startsWith('/videos'))).toEqual([
      '/videos/**',
    ]);
  });

  it('are files to Hosting, not pages of the SPA', () => {
    // The SPA's catch-all takes only paths whose last part has no dot, so a
    // film that is missing answers 404, never `index.html` with a 200.
    const mayTakeAFilm = hosting.rewrites.filter(
      (rewrite) =>
        !String(rewrite['source']).startsWith('/replays') &&
        rewrite['source'] !== '/delete-account'
    );
    expect(mayTakeAFilm).toEqual([SPA]);
  });
});
