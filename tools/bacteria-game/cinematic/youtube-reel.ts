/**
 * Exports the reel of apps/bacteria-wars-cinematic for YouTube: from
 * renders/bacteria-wars-reel.mp4 to
 * apps/bacteria-wars-android/store/promo-video/bacteria-wars-reel-landscape.mp4,
 * where the Android deploy finds the videos it puts on the channel
 * (videos.json there, tools/bacteria-game/deploy-android.ts).
 *
 * The deploy runs on a checkout without Git LFS, so the video it uploads is
 * a plain file, and the render (some 40 MB) is too heavy for one: this copy
 * keeps 1920 x 1080 at about a quarter of the bits. Run it again and commit
 * the result when the reel is cut anew; the deploy uploads a file it has not
 * seen and leaves the video of the old one on the channel.
 *
 * Needs an ffmpeg with libx264 (see ../promo-video/ffmpeg.ts). Run
 * `npx nx run bacteria-wars-cinematic:youtube-reel`; `-- --reel <file>`
 * takes another reel, `--out <file>` writes elsewhere.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { copyFilm, describeFilm, FilmCopy } from './film';
import { filmIn, REEL, rendersDir, workDir, youtubeReel } from './scenes';

/**
 * The reel on YouTube: the render's 1920 x 1080, at a bit rate that makes
 * its 27.5 seconds about 10 MB with the sound, as heavy as the other videos
 * of the folder.
 */
const YOUTUBE_REEL: FilmCopy = { width: 1920, height: 1080, pictureKbps: 2800 };
/** Where the encoder's notes between its two passes go, outside git. */
const WORK = 'youtube-reel';

function main(): void {
  const { values } = parseArgs({
    options: {
      reel: { type: 'string', default: filmIn(rendersDir, REEL) },
      out: { type: 'string', default: youtubeReel },
    },
  });
  const out = resolve(values.out);
  mkdirSync(dirname(out), { recursive: true });
  mkdirSync(workDir(WORK), { recursive: true });
  copyFilm(
    resolve(values.reel),
    out,
    YOUTUBE_REEL,
    resolve(workDir(WORK), REEL)
  );
  console.log(describeFilm(out));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
