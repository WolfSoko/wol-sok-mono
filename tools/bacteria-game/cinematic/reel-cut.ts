/**
 * How films are cut together.
 *
 * The reel: each film fades into the next, so every film but the first
 * starts one fade before the one running until then ends, and the reel is
 * shorter than the films together by one fade per cut.
 *
 * A cut of clips (the trailer): stretches of films, each faded in over the
 * end of the clip before it or cut in hard where that one ends, counted in
 * frames, so a cut lands on the frame it names.
 *
 * Imports nothing, so the tests load it as it is.
 */

/** How long one shot of the reel fades into the next, in seconds. */
export const REEL_FADE = 0.5;

/**
 * When each of a row of stretches starts, counted from the first one's
 * start: `overlaps[k]` before the stretch ahead of it ends.
 */
function startsOf(lengths: number[], overlaps: number[]): number[] {
  const starts: number[] = [];
  let start = 0;
  for (const [k, length] of lengths.entries()) {
    starts.push(start);
    start += length - (overlaps[k + 1] ?? 0);
  }
  return starts;
}

/**
 * When each film of a reel starts, in seconds from the reel's start, for
 * films of the given lengths (seconds) and a fade of `fade` seconds.
 */
export function reelStarts(lengths: number[], fade: number): number[] {
  return startsOf(
    lengths,
    lengths.map(() => fade)
  );
}

/** How long the reel of those films runs, in seconds. */
export function reelLength(lengths: number[], fade: number): number {
  const last = lengths.length - 1;
  return reelStarts(lengths, fade)[last] + lengths[last];
}

/**
 * The ffmpeg filter that fades each film of a reel into the next.
 *
 * For films of the given lengths (seconds) as inputs 0, 1, 2 ... it chains
 * xfade filters: `[0:v][1:v]xfade...[v1];[v1][2:v]xfade...[v2]`; the last
 * label, `[v<count - 1>]`, is the reel. Each fade starts where the film
 * fading in does (`reelStarts`).
 */
export function crossfades(lengths: number[], fade: number): string {
  return reelStarts(lengths, fade)
    .slice(1)
    .map((start, cut) => {
      const from = cut === 0 ? '[0:v]' : `[v${cut}]`;
      const into = cut + 1;
      return `${from}[${into}:v]${xfade(fade, start)}[v${into}]`;
    })
    .join(';');
}

/** The ffmpeg filter that fades one picture into another over `fade` seconds, from `offset` seconds on. */
function xfade(fade: number, offset: number): string {
  return `xfade=transition=fade:duration=${fade}:offset=${offset.toFixed(3)}`;
}

/**
 * How a clip of a cut comes in: faded in over the end of the clip before
 * it, or cut in hard where that one ends.
 */
export type Entrance = 'fade' | 'cut';

/**
 * How a clip stays on after its last frame without freezing: its frames
 * from `from` on, a stretch where the camera stands still, are played back
 * and forth for `frames` more frames, so what moved there keeps moving.
 */
export interface Hold {
  from: number;
  frames: number;
}

/**
 * A clip of a cut: the frames `first` to `last` of a film, counted from 1
 * as its scene script counts them. The first clip of a cut only starts: its
 * entrance is not read.
 */
export interface Clip {
  first: number;
  last: number;
  enters: Entrance;
  hold?: Hold;
}

/** How many frames a clip runs in its cut, with its hold. */
export function clipFrames(clip: Clip): number {
  return clip.last - clip.first + 1 + (clip.hold?.frames ?? 0);
}

/**
 * The frame of the cut (0 is its first) each clip starts on, when a fade
 * takes `fadeFrames` frames: a clip that fades in starts that many frames
 * before the clip ahead of it ends, one that cuts in right at its end.
 */
export function clipStarts(clips: Clip[], fadeFrames: number): number[] {
  return startsOf(
    clips.map(clipFrames),
    clips.map((clip) => (clip.enters === 'fade' ? fadeFrames : 0))
  );
}

/** How many frames the cut of those clips runs. */
export function cutFrames(clips: Clip[], fadeFrames: number): number {
  const last = clips.length - 1;
  return clipStarts(clips, fadeFrames)[last] + clipFrames(clips[last]);
}

/** Counts a trimmed stretch's time from its own first frame. */
const FROM_ZERO = 'setpts=PTS-STARTPTS';
/** ffmpeg's own timebase, the one concat leaves. */
const ONE_TIMEBASE = 'settb=AVTB';

/**
 * The ffmpeg filter graph that joins clips into a cut, at `fps` frames a
 * second: clip k is taken from input k, and `[cut]` is the cut.
 *
 * Each clip is trimmed to its frames (`[c<k>]`) and joined to what is cut
 * so far (`[j<k>]`) by an xfade where it fades in, by a concat where it
 * cuts in. All run on one timebase: xfade refuses inputs that differ in it,
 * and concat leaves its own.
 */
export function joinedClips(
  clips: Clip[],
  fadeFrames: number,
  fps: number
): string {
  const starts = clipStarts(clips, fadeFrames);
  const last = clips.length - 1;
  const steps = clips.map((clip, k) => clipPicture(clip, k));
  for (const [k, clip] of clips.entries()) {
    if (k === 0) {
      continue;
    }
    const joined = `[${k === 1 ? 'c0' : `j${k - 1}`}][c${k}]`;
    const join =
      clip.enters === 'fade'
        ? xfade(fadeFrames / fps, starts[k] / fps)
        : `concat=n=2:v=1:a=0,${ONE_TIMEBASE}`;
    steps.push(`${joined}${join}[j${k}]`);
  }
  steps.push(`[${last === 0 ? 'c0' : `j${last}`}]null[cut]`);
  return steps.join(';');
}

/** The filter that keeps the frames `first` to `last` (counted from 1) of a picture. */
function frames(first: number, last: number): string {
  return `trim=start_frame=${first - 1}:end_frame=${last},${FROM_ZERO}`;
}

/** The filter steps that turn input `k` into the clip's picture, `[c<k>]`. */
function clipPicture(clip: Clip, k: number): string {
  const shown = `${frames(clip.first, clip.last)},${ONE_TIMEBASE}`;
  if (!clip.hold) {
    return `[${k}:v]${shown}[c${k}]`;
  }
  const { from, frames: held } = clip.hold;
  // Back and forth once: `last - 1` down to `from`, then `from + 1` up to `last`.
  const swing = 2 * (clip.last - from);
  const repeats = Math.ceil(held / swing) - 1;
  return [
    `[${k}:v]split=3[shown${k}][back${k}][forth${k}]`,
    `[shown${k}]${shown}[body${k}]`,
    `[back${k}]${frames(from, clip.last - 1)},reverse[gone${k}]`,
    `[forth${k}]${frames(from + 1, clip.last)}[come${k}]`,
    `[gone${k}][come${k}]concat=n=2:v=1:a=0,` +
      `loop=loop=${repeats}:size=${swing}:start=0,` +
      `trim=end_frame=${held},${FROM_ZERO},${ONE_TIMEBASE}[held${k}]`,
    `[body${k}][held${k}]concat=n=2:v=1:a=0,${ONE_TIMEBASE}[c${k}]`,
  ].join(';');
}
