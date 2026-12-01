/**
 * Cuts the trailer of apps/bacteria-wars-cinematic, as its shots.json
 * describes it (`trailer`), into renders/bacteria-wars-trailer.mp4: the
 * reel's feature shots, each fading into the next; the boss montage, a
 * snippet of each boss reveal cut in hard on the music's beats; and the end
 * card, the title dish held on under the game's name. The name is the
 * trailer's only text, so it is the same film in every language.
 *
 * - The cut is worked out by trailer-cut.ts, from the films' lengths.
 * - The title is title-card.html, drawn by a browser with the game's face
 *   (title-card.ts) and faded in once the title dish's camera stands still.
 * - The soundtrack is the trailer's own, as the reel's is: every shot's
 *   sound laid where the shot starts, two bars of the bosses' music over
 *   the montage, the end card's bells ringing through its hold
 *   (sound/soundtracks.ts).
 *
 * The title card and the soundtrack are written to
 * dist/bacteria-wars-cinematic/trailer/.
 *
 * Every film it takes from must have been rendered first (renders/<name>.mp4,
 * see render.ts): cut the trailer again when one of them is rendered anew,
 * then export it for YouTube (youtube-trailer.ts). Needs an ffmpeg with
 * libx264 (see ../promo-video/ffmpeg.ts) and Playwright's Chromium. Run
 * `npx nx run bacteria-wars-cinematic:trailer`; `-- --films <folder>` takes
 * the films from another folder than renders, `--out <file>` writes the
 * trailer elsewhere.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cutClips, describeFilm, Picture, pictureOf } from './film';
import { assertFileKind } from './film-files';
import { REEL_FADE } from './reel-cut';
import {
  filmIn,
  rendersDir,
  sceneName,
  shots,
  TRAILER,
  workDir,
} from './scenes';
import { trailerSoundtrack } from './sound/soundtracks';
import { FPS } from './sound/take';
import { writeTitleCard } from './title-card';
import { TITLE_FADE_SECONDS, trailerCut } from './trailer-cut';

/** Where the title card and the soundtrack go, outside git. */
const WORK = 'trailer';

/** The pictures of the trailer's films, by scene: all at one frame rate, or the cut would not land on its frames. */
function picturesOf(scenes: string[], filmsDir: string): Map<string, Picture> {
  const pictures = new Map<string, Picture>();
  for (const scene of new Set(scenes)) {
    const film = filmIn(filmsDir, sceneName(scene));
    // Refuses a film that is missing, and the pointer a checkout without Git LFS has in its place.
    assertFileKind(film, 'mp4');
    pictures.set(scene, pictureOf(film));
  }
  const rates = new Set([...pictures.values()].map((picture) => picture.fps));
  if (rates.size !== 1) {
    throw new Error(
      `the trailer's films run at ${[...rates].join(' and ')} frames a second: one rate for all`
    );
  }
  // The soundtrack counts its cues in frames of FPS: at another rate picture and sound would drift apart.
  if (!rates.has(FPS)) {
    throw new Error(
      `the trailer's films run at ${[...rates][0]} frames a second, its soundtrack is written for ${FPS}`
    );
  }
  return pictures;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      films: { type: 'string', default: rendersDir },
      out: { type: 'string', default: filmIn(rendersDir, TRAILER) },
    },
  });
  const filmsDir = resolve(values.films);
  const { trailer } = shots();
  const scenes = [
    ...trailer.shots,
    ...trailer.bosses.map((snippet) => snippet.scene),
    trailer.endCard.scene,
  ];
  const pictures = picturesOf(scenes, filmsDir);
  const [{ fps }] = pictures.values();
  const fadeFrames = REEL_FADE * fps;
  const cut = trailerCut(
    trailer,
    (scene) => pictures.get(scene)?.frames ?? 0,
    fadeFrames
  );

  mkdirSync(workDir(WORK), { recursive: true });
  const wav = join(workDir(WORK), `${TRAILER}.wav`);
  writeFileSync(wav, trailerSoundtrack(cut));
  const title = join(workDir(WORK), 'title.png');
  await writeTitleCard(title);

  const out = resolve(values.out);
  cutClips(
    {
      films: cut.clips.map((clip) => filmIn(filmsDir, sceneName(clip.scene))),
      clips: cut.clips,
      fps,
      fadeFrames,
      title: {
        png: title,
        fromFrame: cut.titleFrom,
        fadeSeconds: TITLE_FADE_SECONDS,
      },
      // The picture goes dark while the last of the sound dies away (a mix fades out over its last second).
      fadeOutFrames: fadeFrames,
    },
    wav,
    out
  );
  console.log(`${cut.clips.length} clips: ${describeFilm(out)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
