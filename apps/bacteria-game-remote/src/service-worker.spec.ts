import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Config, Filesystem, Generator } from '@angular/service-worker/config';

/**
 * The PWA's service worker answers navigations with the cached
 * `index.html`; the public replay pages are the `publicSite` function's
 * (Hosting rewrites `/replays` and below), so it lets them through to the
 * network, keeping Angular's defaults for the rest.
 *
 * It also keeps its hands off the films of `/videos/` (`src/videos`): a
 * player asks for a film in parts (Range requests), Angular's service worker
 * answers a part from its cache with the whole file and a plain 200, and
 * Safari then refuses to play. Prefetching them would also make every
 * install download megabytes nobody asked for. A request no group matches
 * goes to the network as it is, so the films play only online and the game
 * itself stays offline-capable. `ngsw-config.json` holds no comments: a
 * group that comes to match `/videos/**` fails here.
 */
describe('service worker', () => {
  const config = JSON.parse(
    readFileSync(join(__dirname, '../ngsw-config.json'), 'utf8')
  ) as Config;

  it("leaves the public replay pages and the static deletion page to the network, the SPA's defaults to itself", () => {
    expect(config.navigationUrls).toEqual([
      '/**',
      '!/**/*.*',
      '!/**/*__*',
      '!/**/*__*/**',
      '!/replays',
      '!/replays/**',
      '!/delete-account',
    ]);
  });

  describe('and the films', () => {
    const FILMS = readdirSync(join(__dirname, 'videos')).map(
      (file) => `/videos/${file}`
    );
    /** A file of every kind the groups cache, beside the films. */
    const CACHED = [
      '/index.html',
      '/main-ABCDEFGH.js',
      '/styles-ABCDEFGH.css',
      '/icons/icon-192.png',
      '/assets/level.json',
      '/media/atkinson-hyperlegible.woff2',
      '/fonts/bricolage-grotesque.woff2',
    ];
    /** A build output holding those files, as `ngsw-config` reads one. */
    const built: Filesystem = {
      list: () => Promise.resolve([...CACHED, ...FILMS]),
      read: () => Promise.resolve(''),
      hash: (file) => Promise.resolve(file),
      write: () => Promise.resolve(),
    };
    /** `ngsw.json`, as far as it says what the service worker answers. */
    interface Manifest {
      assetGroups: { urls: string[]; patterns: string[] }[];
      dataGroups?: { patterns: string[] }[];
      hashTable: Record<string, string>;
    }
    let manifest: Manifest;

    beforeAll(async () => {
      manifest = (await new Generator(built, '/').process(config)) as Manifest;
    });

    it('are in no group of the cache, which holds the rest of the build', () => {
      // Without a film in the build the test would hold for any config.
      expect(FILMS.some((file) => file.endsWith('.mp4'))).toBe(true);
      const urls = manifest.assetGroups.flatMap((group) => group.urls);
      expect(urls.sort()).toEqual([...CACHED].sort());
      expect(Object.keys(manifest.hashTable).sort()).toEqual(
        [...CACHED].sort()
      );
    });

    it('match no URL pattern of an asset or data group', () => {
      const patterns = [
        ...manifest.assetGroups,
        ...(manifest.dataGroups ?? []),
      ].flatMap((group) => group.patterns);
      const taken = FILMS.filter((film) =>
        patterns.some((pattern) => new RegExp(pattern).test(film))
      );
      expect(taken).toEqual([]);
    });
  });
});
