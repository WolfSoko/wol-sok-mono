/**
 * Exports the trailer of apps/bacteria-wars-cinematic for YouTube: from
 * renders/bacteria-wars-trailer.mp4 (cut by trailer.ts) to
 * apps/bacteria-wars-android/store/promo-video/bacteria-wars-trailer-landscape.mp4,
 * where the Android deploy finds the videos it puts on the channel
 * (videos.json there, tools/bacteria-game/deploy-android.ts).
 *
 * The deploy runs on a checkout without Git LFS, so the video it uploads is
 * a plain file, and the render (some 50 MB) is too heavy for one: this copy
 * keeps 1920 x 1080 at about a quarter of the bits. Run it again and commit
 * the result when the trailer is cut anew; the deploy uploads a file it has
 * not seen and leaves the video of the old one on the channel.
 *
 * Needs an ffmpeg with libx264 (see ../promo-video/ffmpeg.ts). Run
 * `npx nx run bacteria-wars-cinematic:youtube-trailer`; `-- --trailer <file>`
 * takes another trailer, `--out <file>` writes elsewhere.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { copyFilm, describeFilm, FilmCopy } from './film';
import { filmIn, rendersDir, TRAILER, workDir, youtubeTrailer } from './scenes';

/**
 * The trailer on YouTube: the render's 1920 x 1080, at the bit rate the reel
 * had there (10 MB for its 27.5 seconds), which makes the trailer's 36
 * seconds about 13.5 MB with the sound.
 */
const YOUTUBE_TRAILER: FilmCopy = {
  width: 1920,
  height: 1080,
  pictureKbps: 2800,
};
/** Where the encoder's notes between its two passes go, outside git. */
const WORK = 'youtube-trailer';

function main(): void {
  const { values } = parseArgs({
    options: {
      trailer: { type: 'string', default: filmIn(rendersDir, TRAILER) },
      out: { type: 'string', default: youtubeTrailer },
    },
  });
  const out = resolve(values.out);
  mkdirSync(dirname(out), { recursive: true });
  mkdirSync(workDir(WORK), { recursive: true });
  copyFilm(
    resolve(values.trailer),
    out,
    YOUTUBE_TRAILER,
    resolve(workDir(WORK), TRAILER)
  );
  console.log(describeFilm(out));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
