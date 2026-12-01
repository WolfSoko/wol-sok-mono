/**
 * Encodes the films of apps/bacteria-wars-cinematic, each with its sound:
 * a film from its frames, a film that exists with a soundtrack laid onto
 * it, the reel cut from films and the trailer cut from clips of them, under
 * the game's name. The picture is H.264 (CRF 18), the sound
 * the scene's synthesised soundtrack (sound/soundtracks.ts) as AAC,
 * loudness-normalised to -14 LUFS as the promo videos.
 *
 * And the lighter copies of those films for where they are shown, the game
 * and YouTube (`copyFilm`), with a poster (`writePoster`): a smaller
 * picture at a set bit rate, the sound as it is.
 *
 * Needs an ffmpeg with libx264 (see ../promo-video/ffmpeg.ts).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { renameSync, statSync, writeFileSync } from 'node:fs';
import { ffmpeg } from '../promo-video/ffmpeg';
import { assertFileKind } from './film-files';
import {
  Clip,
  crossfades,
  cutFrames,
  joinedClips,
  reelLength,
} from './reel-cut';
import { Soundtrack } from './sound/soundtracks';

const PICTURE_CODEC = [
  '-c:v',
  'libx264',
  '-preset',
  'slow',
  '-crf',
  '18',
  '-pix_fmt',
  'yuv420p',
];
/**
 * loudnorm stamps the last stretch it lets go of (some three seconds before
 * the end) a moment late; the encoder then leaves a hole there and drops as
 * much at the end. asetpts counts the samples anew, so none is lost.
 */
const SOUND_CODEC = [
  '-af',
  'loudnorm=I=-14:TP=-1.5:LRA=11,asetpts=N/SR/TB',
  '-c:a',
  'aac',
  '-b:a',
  '192k',
  '-ar',
  '44100',
];
/** The index first in the file, so a player starts before all of it has loaded. */
const FAST_START = ['-movflags', '+faststart'];

/**
 * swscale's exact arithmetic. Its default is faster and, converting a
 * picture from one YUV matrix to another, about 1.5 of 255 steps too dark.
 */
const EXACT = 'accurate_rnd+full_chroma_int';
/**
 * The picture of a copy: H.264 as every browser and phone plays it (High
 * profile, level 4.0, which also caps the reference frames `veryslow` would
 * take beyond what hardware decoders hold), spending its bits by how dark a
 * place is (aq-mode 3) and keeping the faint detail of flat places that x264
 * would drop to save bits (the dither below is such detail).
 */
const COPY_CODEC = [
  '-c:v',
  'libx264',
  '-preset',
  'veryslow',
  '-profile:v',
  'high',
  '-level:v',
  '4.0',
  '-pix_fmt',
  'yuv420p',
  '-x264-params',
  'aq-mode=3:no-dct-decimate=1:no-fast-pskip=1',
];
/**
 * The matrix a copy's picture is converted to and named with. The films
 * encoded from frames (`encodeFilm`) hold BT.601 without saying so, which is
 * what ffmpeg writes and reads when no matrix is named; a browser takes
 * BT.709 for a picture of this size and would show their colours a little
 * off. A copy says what it holds.
 */
const COPY_MATRIX = 'bt709';
/**
 * Dark, even places band once the render's grain is scaled and encoded
 * away: 8 bits have too few steps for a slow gradient near black. So a copy
 * gets a fine noise there, in the brightness only: at full strength up to
 * `DITHER_FULL_UP_TO` (luma, 16 is black), fading out towards
 * `DITHER_ENDS_AT`, above which the picture stays as it is and no bits go
 * into noise.
 */
const DITHER_STRENGTH = 3;
const DITHER_FULL_UP_TO = 24;
const DITHER_ENDS_AT = 56;
const FULL_MASK = 255;
/** A JPEG's quality on ffmpeg's scale, from 2 (best) to 31. */
const POSTER_QUALITY = '4';
const BYTES_PER_KILOBYTE = 1000;

/** A film's picture: how many frames, at how many a second. */
export interface Picture {
  frames: number;
  fps: number;
}

export function pictureSeconds({ frames, fps }: Picture): number {
  return frames / fps;
}

export function runFfmpeg(args: string[]): void {
  execFileSync(ffmpeg(), ['-y', '-loglevel', 'error', ...args], {
    stdio: 'inherit',
  });
}

/**
 * What ffmpeg reports when run with those arguments. It writes that to
 * stderr, and ends with an error when given an input but no output.
 */
function ffmpegReport(args: string[]): string {
  const run = spawnSync(ffmpeg(), ['-hide_banner', ...args], {
    encoding: 'utf8',
  });
  if (run.error) {
    throw run.error;
  }
  return run.stderr;
}

/**
 * The picture of a film file, counted from its video stream: the file's own
 * length would also count sound that runs a moment longer.
 */
export function pictureOf(film: string): Picture {
  // Copying the video stream to nowhere makes ffmpeg count its frames.
  const toNowhere = ['-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'];
  const report = ffmpegReport(['-i', film, ...toNowhere]);
  const fps = /Video:.* (\d+(?:\.\d+)?) fps/.exec(report);
  const frames = [...report.matchAll(/frame=\s*(\d+)/g)].at(-1);
  if (!fps || !frames) {
    throw new Error(`ffmpeg reports no picture for ${film}`);
  }
  return { frames: Number(frames[1]), fps: Number(fps[1]) };
}

/**
 * Writes a scene's soundtrack as a WAV file, for a film of that picture. A
 * soundtrack written for another length or frame rate is refused: its
 * effects would miss what they belong to.
 */
export function writeSoundtrack(
  soundtrack: Soundtrack,
  picture: Picture,
  wav: string
): void {
  if (soundtrack.frames !== picture.frames || soundtrack.fps !== picture.fps) {
    throw new Error(
      `the soundtrack is written for ${soundtrack.frames} frames at ` +
        `${soundtrack.fps} fps, the film has ${picture.frames} at ` +
        `${picture.fps}: bring its cues in tools/bacteria-game/cinematic/sound ` +
        'in line with the scene script'
    );
  }
  writeFileSync(wav, soundtrack.wav());
}

/** Encodes the frames `frame_<number>.png` of a folder and a soundtrack into a film. */
export function encodeFilm(
  framesDir: string,
  firstFrame: number,
  picture: Picture,
  wav: string,
  out: string
): void {
  runFfmpeg([
    '-framerate',
    String(picture.fps),
    '-start_number',
    String(firstFrame),
    '-i',
    `${framesDir}/frame_%04d.png`,
    '-i',
    wav,
    ...PICTURE_CODEC,
    ...SOUND_CODEC,
    '-t',
    String(pictureSeconds(picture)),
    ...FAST_START,
    out,
  ]);
}

/**
 * Lays a soundtrack onto a film that exists, in place: the video stream is
 * copied as it is, sound the film had is replaced.
 */
export function dubFilm(film: string, wav: string): void {
  const dubbed = film.replace(/\.mp4$/, '.dubbed.mp4');
  runFfmpeg([
    '-i',
    film,
    '-i',
    wav,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'copy',
    ...SOUND_CODEC,
    '-t',
    String(pictureSeconds(pictureOf(film))),
    ...FAST_START,
    dubbed,
  ]);
  renameSync(dubbed, film);
}

/**
 * Cuts films into a reel, each fading into the next over `fade` seconds,
 * under one soundtrack; the films' own sound is left out.
 */
export function cutReel(
  films: string[],
  lengths: number[],
  fade: number,
  wav: string,
  out: string
): void {
  runFfmpeg([
    ...films.flatMap((film) => ['-i', film]),
    '-i',
    wav,
    '-filter_complex',
    crossfades(lengths, fade),
    '-map',
    `[v${films.length - 1}]`,
    '-map',
    `${films.length}:a:0`,
    ...PICTURE_CODEC,
    ...SOUND_CODEC,
    '-t',
    String(reelLength(lengths, fade)),
    ...FAST_START,
    out,
  ]);
}

/** A picture of the films' size laid over a cut: the game's name on the trailer. */
export interface Title {
  /** A PNG, transparent but for the title. */
  png: string;
  /** The frame of the cut (0 is its first) on which it starts to fade in. */
  fromFrame: number;
  fadeSeconds: number;
}

/** A film cut from clips of other films. */
export interface ClipCut {
  /** The film each clip is taken from, clip by clip. */
  films: string[];
  clips: Clip[];
  fps: number;
  /** How many frames a clip that fades in takes to. */
  fadeFrames: number;
  title: Title;
  /** How many frames the cut's end takes to fade to black. */
  fadeOutFrames: number;
}

/**
 * The ffmpeg filter graph of a cut of clips: the clips joined (`[cut]`),
 * the title faded in over them and the end faded to black, as `[film]`.
 * The title is the input after the clips' films.
 *
 * The title is laid on at full colour resolution and the picture brought
 * back to the films' afterwards: laid straight onto their halved colour
 * planes, the orange of its second line would fray at the edges. The way
 * there and back leaves the films' own colour as it was.
 */
function clipCutPicture(cut: ClipCut, frames: number): string {
  const { clips, fps, fadeFrames, title, fadeOutFrames } = cut;
  const titleIn = `fade=in:st=${asSeconds(title.fromFrame, fps)}:d=${title.fadeSeconds}:alpha=1`;
  const toBlack =
    `fade=out:st=${asSeconds(frames - fadeOutFrames, fps)}` +
    `:d=${asSeconds(fadeOutFrames, fps)}`;
  return [
    joinedClips(clips, fadeFrames, fps),
    '[cut]format=yuv444p[picture]',
    `[${clips.length}:v]format=rgba,${titleIn}[title]`,
    `[picture][title]overlay=format=yuv444,${toBlack},format=yuv420p[film]`,
  ].join(';');
}

/** A frame count as seconds, to the millisecond, as ffmpeg's options take them. */
function asSeconds(frames: number, fps: number): string {
  return (frames / fps).toFixed(3);
}

/**
 * Cuts clips of films into one film under one soundtrack, the title over
 * it; the films' own sound is left out.
 */
export function cutClips(cut: ClipCut, wav: string, out: string): void {
  const frames = cutFrames(cut.clips, cut.fadeFrames);
  const length = asSeconds(frames, cut.fps);
  const sound = cut.films.length + 1;
  // A still picture, shown at the films' rate for as long as the cut runs.
  const still = ['-loop', '1', '-framerate', String(cut.fps), '-t', length];
  runFfmpeg([
    ...cut.films.flatMap((film) => ['-i', film]),
    ...still,
    '-i',
    cut.title.png,
    '-i',
    wav,
    '-filter_complex',
    clipCutPicture(cut, frames),
    '-map',
    '[film]',
    '-map',
    `${sound}:a:0`,
    ...PICTURE_CODEC,
    ...SOUND_CODEC,
    '-t',
    length,
    ...FAST_START,
    out,
  ]);
}

/**
 * A copy of a film for where it is shown: the picture it is scaled to, and
 * the bits a second of that picture takes on average. The size of a copy
 * follows from its length.
 */
export interface FilmCopy {
  width: number;
  height: number;
  /** In kbit/s. */
  pictureKbps: number;
}

/** The ffmpeg filter graph that turns a film's picture into a copy's. */
function copyPicture({ width, height }: FilmCopy): string {
  const scaled =
    `scale=${width}:${height}:flags=lanczos+${EXACT}` +
    `:out_color_matrix=${COPY_MATRIX}:out_range=tv,format=yuv420p`;
  const fade = FULL_MASK / (DITHER_ENDS_AT - DITHER_FULL_UP_TO);
  const darkness = `lutyuv=y='clip((${DITHER_ENDS_AT}-val)*${fade},0,${FULL_MASK})'`;
  return [
    `[0:v]${scaled},split=3[clean][to_dither][to_mask]`,
    `[to_dither]noise=c0s=${DITHER_STRENGTH}:c0f=t[dithered]`,
    `[to_mask]${darkness}[dark]`,
    // Plane 1 is the brightness: the colour stays the clean picture's.
    '[clean][dithered][dark]maskedmerge=planes=1[picture]',
  ].join(';');
}

/**
 * Writes a lighter copy of a film. The picture is encoded in two passes, so
 * it meets its bit rate and spends the bits where the film needs them;
 * `passLog` is where the first pass leaves its notes for the second. The
 * sound is copied as it is: it is loudness-normalised already, and encoding
 * it again would only lose.
 *
 * A film that is not there is refused, and so is the pointer a checkout
 * without Git LFS has in its place.
 */
export function copyFilm(
  film: string,
  out: string,
  copy: FilmCopy,
  passLog: string
): void {
  assertFileKind(film, 'mp4');
  const picture = [
    '-i',
    film,
    '-filter_complex',
    copyPicture(copy),
    '-map',
    '[picture]',
    ...COPY_CODEC,
    '-colorspace',
    COPY_MATRIX,
    '-b:v',
    `${copy.pictureKbps}k`,
    '-passlogfile',
    passLog,
  ];
  runFfmpeg([...picture, '-pass', '1', '-an', '-f', 'null', '-']);
  runFfmpeg([
    ...picture,
    '-pass',
    '2',
    '-map',
    '0:a:0',
    '-c:a',
    'copy',
    ...FAST_START,
    out,
  ]);
}

/**
 * Writes a film's first frame as a JPEG of the film's size: the picture a
 * player shows until the film starts, so the two must be the same. A JPEG
 * holds BT.601 over the full range by its standard, so the frame is
 * converted to that.
 */
export function writePoster(film: string, poster: string): void {
  runFfmpeg([
    '-i',
    film,
    '-frames:v',
    '1',
    '-vf',
    `scale=flags=${EXACT}:out_color_matrix=bt601:out_range=pc,format=yuv420p`,
    '-q:v',
    POSTER_QUALITY,
    '-update',
    '1',
    poster,
  ]);
}

/**
 * One line about a film file: its length, picture size and streams, as
 * ffmpeg reports them, and how heavy it is.
 */
export function describeFilm(film: string): string {
  const report = ffmpegReport(['-i', film]);
  const length = /Duration: ([\d:.]+)/.exec(report)?.[1] ?? 'unknown length';
  const size = /Video:.*?, (\d+x\d+)/.exec(report)?.[1] ?? 'unknown size';
  const kiloBytes = Math.round(statSync(film).size / BYTES_PER_KILOBYTE);
  const streams = [
    ...report.matchAll(/Stream #\d+:\d+.*?: (Video|Audio): (\w+)/g),
  ]
    .map((stream) => `${stream[1].toLowerCase()} ${stream[2]}`)
    .join(', ');
  return `${film}: ${length}, ${size}, ${streams}, ${kiloBytes} kB`;
}
