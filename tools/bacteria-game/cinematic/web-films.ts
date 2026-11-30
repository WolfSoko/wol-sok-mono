/**
 * Exports the films the game plays (`game` in the shots.json of
 * apps/bacteria-wars-cinematic) from their renders into
 * apps/bacteria-game-remote/src/videos, which the game's site serves as
 * `/videos/`: each as `<name>.mp4`, light enough to stream on a phone, and
 * `<name>.jpg`, its first frame, the poster a player shows until the film
 * starts.
 *
 * The renders are too heavy for a game (1080p, some 10 Mbit/s) and are Git
 * LFS files, which neither CI nor the deploy checks out. So the exported
 * films are committed as plain files: run this again and commit the result
 * whenever a film of the game is rendered anew. A render that is missing, or
 * is the pointer a checkout without LFS has in its place, is refused.
 *
 * Needs an ffmpeg with libx264 (see ../promo-video/ffmpeg.ts). Run
 * `npx nx run bacteria-wars-cinematic:web-films`; `-- --films <folder>`
 * takes the renders from another folder, `--out <folder>` writes elsewhere.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { copyFilm, describeFilm, FilmCopy, writePoster } from './film';
import {
  filmIn,
  gameFilmsDir,
  posterOf,
  rendersDir,
  sceneName,
  shots,
  workDir,
} from './scenes';

/**
 * A film inside the game: 1280 x 720, which fills a phone's screen, at a bit
 * rate that makes a 5 second film about 1 MB with its sound and the first
 * cinematic (13.3 seconds) under 3 MB.
 */
const GAME_FILM: FilmCopy = { width: 1280, height: 720, pictureKbps: 1450 };
/** Where the encoder's notes between its two passes go, outside git. */
const WORK = 'web-films';

function main(): void {
  const { values } = parseArgs({
    options: {
      films: { type: 'string', default: rendersDir },
      out: { type: 'string', default: gameFilmsDir },
    },
  });
  const scenes = shots().game;
  if (scenes.length === 0) {
    throw new Error('shots.json lists no film for the game: nothing to export');
  }
  const outDir = resolve(values.out);
  mkdirSync(outDir, { recursive: true });
  mkdirSync(workDir(WORK), { recursive: true });
  for (const name of scenes.map(sceneName)) {
    const film = filmIn(outDir, name);
    copyFilm(
      filmIn(resolve(values.films), name),
      film,
      GAME_FILM,
      resolve(workDir(WORK), name)
    );
    writePoster(film, posterOf(film));
    console.log(describeFilm(film));
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
