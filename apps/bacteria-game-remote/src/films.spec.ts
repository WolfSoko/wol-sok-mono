import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { FILM_IDS, filmSources } from '@wolsok/feat-lazy-bac-game';

/**
 * The game's films are files of this site: `src/videos`, which the build
 * ships as `/videos` (`project.json`). The game's catalog names them
 * (`films/film-catalog.ts` in the game lib) and asks the site for each
 * film's picture and its poster. A film the catalog names without its
 * files would fail open in the game, unseen; a file no film names would
 * ship for nothing.
 */
describe('the films of the game site', () => {
  const served = readdirSync(join(__dirname, 'videos')).map(
    (file) => `/videos/${file}`
  );

  it.each(FILM_IDS)('serves the picture and the poster of %s', (id) => {
    const { video, poster } = filmSources(id, true);

    expect(video).toMatch(/^\/videos\/[a-z-]+\.mp4$/);
    expect(poster).toMatch(/^\/videos\/[a-z-]+\.jpg$/);
    expect(served).toContain(video);
    expect(served).toContain(poster);
  });

  it('serves no file that no film of the game asks for', () => {
    const asked = FILM_IDS.flatMap((id) => {
      const { video, poster } = filmSources(id, true);
      return [video, poster];
    });

    expect(served.filter((file) => !asked.includes(file))).toEqual([]);
  });
});
