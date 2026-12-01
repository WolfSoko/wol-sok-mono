/**
 * How the trailer is cut: from what apps/bacteria-wars-cinematic/shots.json
 * says of it (`trailer`) to the clips, in the cut's order, each with the
 * frame it starts on.
 *
 * The trailer is the reel's feature shots, each fading into the next, then
 * the boss montage, a snippet of each boss reveal cut in hard on the
 * music's beats, then the end card: the title dish, held on under the
 * game's name. Every part starts on a bar line of the music, a shot's
 * spacing after the part before (sound/score.ts), so the bosses cut in
 * where the last shot would have begun to fade out.
 *
 * Imports only reel-cut.ts, by its file name and its types as types, so the
 * tests load it as it is.
 */
import type { Clip } from './reel-cut.ts';
import { clipFrames, clipStarts, cutFrames } from './reel-cut.ts';

/** How long the title takes to fade in, in seconds: as over the game's intro (its film player's `$title-fade`). */
export const TITLE_FADE_SECONDS = 0.6;

/** A snippet of a boss reveal: its frames `from` to `to`, counted from 1 as the scene script counts them. */
export interface BossSnippet {
  scene: string;
  from: number;
  to: number;
  /** What those frames show, for whoever chooses them anew. */
  shows: string;
}

/** The end card: a film held on after its last frame, the game's name over it. */
export interface EndCard {
  scene: string;
  /** The film's frame from which its camera stands still: from there on to its end it is played back and forth for the hold. */
  stillFrom: number;
  /** The film's frame on which the title starts to fade in. */
  titleFrom: number;
  /** How many frames the card stays on after the film's last. */
  holdFrames: number;
}

/** The trailer as shots.json describes it. */
export interface TrailerShots {
  /** The feature shots it opens with, in order: scenes of the reel. */
  shots: string[];
  /** The boss montage, in order. */
  bosses: BossSnippet[];
  endCard: EndCard;
}

/** What a clip of the trailer is: a feature shot, a boss snippet or the end card. */
export type TrailerPart = 'shot' | 'boss' | 'end-card';

/** A clip of the trailer: where it is from and the frame of the trailer (0 is its first) it starts on. */
export interface TrailerClip extends Clip {
  scene: string;
  part: TrailerPart;
  start: number;
}

export interface TrailerCut {
  clips: TrailerClip[];
  /** How many frames the trailer runs. */
  frames: number;
  /** The frame of the trailer on which the title starts to fade in. */
  titleFrom: number;
}

/**
 * The trailer's cut, for films of `filmFrames(scene)` frames and fades of
 * `fadeFrames` frames. Refuses a trailer that names frames its films do not
 * have, or a title before the end card's camera stands still.
 */
export function trailerCut(
  trailer: TrailerShots,
  filmFrames: (scene: string) => number,
  fadeFrames: number
): TrailerCut {
  const { shots, bosses, endCard } = trailer;
  if (shots.length === 0 || bosses.length === 0) {
    throw new Error('the trailer needs a feature shot and a boss snippet');
  }
  const parts = [
    ...shots.map((scene, k) =>
      // The bosses cut in on the bar line: the last shot gives up the stretch it would have faded out over.
      featureShot(scene, filmFrames(scene), k === shots.length - 1, fadeFrames)
    ),
    ...bosses.map((snippet) => bossClip(snippet, filmFrames(snippet.scene))),
    endCardClip(endCard, filmFrames(endCard.scene)),
  ];
  const starts = clipStarts(parts, fadeFrames);
  const clips = parts.map((part, k) => ({ ...part, start: starts[k] }));
  return {
    clips,
    frames: cutFrames(parts, fadeFrames),
    titleFrom: clips[clips.length - 1].start + endCard.titleFrom - 1,
  };
}

/** How many frames the clips of one part of a trailer run together, and the frame the first starts on. */
export function partOf(
  cut: TrailerCut,
  part: TrailerPart
): { start: number; frames: number } {
  const clips = cut.clips.filter((clip) => clip.part === part);
  const last = clips[clips.length - 1];
  return {
    start: clips[0].start,
    frames: last.start + clipFrames(last) - clips[0].start,
  };
}

type Part = Omit<TrailerClip, 'start'>;

function featureShot(
  scene: string,
  frames: number,
  cutOff: boolean,
  fadeFrames: number
): Part {
  const last = cutOff ? frames - fadeFrames : frames;
  if (last < 1) {
    throw new Error(`${scene} is shorter than a fade: no shot for the trailer`);
  }
  return { scene, part: 'shot', first: 1, last, enters: 'fade' };
}

function bossClip({ scene, from, to }: BossSnippet, frames: number): Part {
  if (!(from >= 1 && from <= to && to <= frames)) {
    throw new Error(
      `the trailer takes the frames ${from} to ${to} of ${scene}, which has 1 to ${frames}`
    );
  }
  return { scene, part: 'boss', first: from, last: to, enters: 'cut' };
}

function endCardClip(card: EndCard, frames: number): Part {
  const { scene, stillFrom, titleFrom, holdFrames } = card;
  if (!(stillFrom >= 1 && stillFrom < frames) || holdFrames < 0) {
    throw new Error(
      `the trailer's end card holds ${scene} from its frame ${stillFrom} for ` +
        `${holdFrames} frames more; the film has 1 to ${frames}`
    );
  }
  if (!(titleFrom >= stillFrom && titleFrom <= frames + holdFrames)) {
    throw new Error(
      `the trailer's title comes in on frame ${titleFrom} of ${scene}: it ` +
        `needs the camera to stand still (from ${stillFrom}) and the card to ` +
        `be still on (until ${frames + holdFrames})`
    );
  }
  return {
    scene,
    part: 'end-card',
    first: 1,
    last: frames,
    enters: 'cut',
    ...(holdFrames > 0 && { hold: { from: stillFrom, frames: holdFrames } }),
  };
}
