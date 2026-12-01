/**
 * The soundtracks of the films of apps/bacteria-wars-cinematic, synthesised
 * and seeded: every run writes the same sound. Each film has one of its own
 * (films/), with effects on the frames its scene script gives; a scene
 * without one is refused, so no film comes out silent.
 *
 * The feature shots share key, tempo and a chord progression (score.ts), a
 * chord per shot by its place in shots.json, so the reel's soundtrack is not
 * six soundtracks faded into each other but one mix with every shot's sound
 * laid at its start. The trailer's is such a mix too, with two bars of the
 * bosses' music between the shots and the end card.
 */
import { Mix } from '../../promo-video/synth';
import { clipFrames, REEL_FADE, reelLength, reelStarts } from '../reel-cut';
import { sceneName, shots } from '../scenes';
import { partOf, TrailerCut, TrailerPart } from '../trailer-cut';
import { BACTERIA_FIGHT_FRAMES, bacteriaFight } from './films/bacteria-fight';
import { bossMontage } from './films/boss-montage';
import { dishDuel } from './films/dish-duel';
import { feeding } from './films/feeding';
import { gateBoost } from './films/gate-boost';
import { heartbeatShot } from './films/heartbeat';
import { LEVIATHAN_FRAMES, leviathan } from './films/leviathan';
import { MELTDOWN_FRAMES, meltdown } from './films/meltdown';
import { PATIENT_ZERO_FRAMES, patientZero } from './films/patient-zero';
import { phageStrike } from './films/phage-strike';
import { endCard, titleDish } from './films/title-dish';
import { A_MINOR, chordOfShot, SHOT_FRAMES, ShotScore } from './score';
import { filmSeconds, FPS, Take } from './take';

/** Films of their own length and music, no shots of the reel: the first cinematic and the boss reveals. */
const OWN_FILMS = new Map<
  string,
  { frames: number; compose: (mix: Mix) => void }
>([
  ['bacteria-fight', { frames: BACTERIA_FIGHT_FRAMES, compose: bacteriaFight }],
  ['meltdown', { frames: MELTDOWN_FRAMES, compose: meltdown }],
  ['patient-zero', { frames: PATIENT_ZERO_FRAMES, compose: patientZero }],
  ['leviathan', { frames: LEVIATHAN_FRAMES, compose: leviathan }],
]);

/** The feature shots' scores, by the name of their scene (`sceneName()`). */
const SHOT_SCORES = new Map<string, ShotScore>([
  ['dish-duel', dishDuel],
  ['feeding', feeding],
  ['gate-boost', gateBoost],
  ['phage-strike', phageStrike],
  ['heartbeat', heartbeatShot],
  ['title-dish', titleDish],
]);

export interface Soundtrack {
  /** The frames of the film it is written for: END of its scene script. */
  frames: number;
  /** Frames per second of that film. */
  fps: number;
  /** The soundtrack as a 16-bit stereo WAV file of the film's length. */
  wav(): Buffer;
}

/**
 * The soundtrack of a scene, named as its script (`dish_duel`) or its film
 * (`dish-duel`). Throws for a scene that has none.
 */
export function soundtrackOf(scene: string): Soundtrack {
  const name = sceneName(scene);
  const own = OWN_FILMS.get(name);
  if (own) {
    return film(own.frames, own.compose);
  }
  const score = SHOT_SCORES.get(name);
  if (!score) {
    throw new Error(
      `no soundtrack for the scene ${name}: every film has sound, so write ` +
        'one in tools/bacteria-game/cinematic/sound/films and list it in ' +
        'sound/soundtracks.ts'
    );
  }
  return film(SHOT_FRAMES, (mix) =>
    score(
      new Take(mix, 0, mix.seconds, REEL_FADE),
      chordOfShot(placeInReel(name))
    )
  );
}

/**
 * The reel's soundtrack: each shot's sound laid where the shot starts when
 * films of the given lengths (seconds) fade into each other over `fade`
 * seconds, on the chord of its place, as one 16-bit stereo WAV file.
 */
export function reelSoundtrack(
  scenes: string[],
  lengths: number[],
  fade: number = REEL_FADE
): Buffer {
  const scores = scenes.map(reelScore);
  const starts = reelStarts(lengths, fade);
  const mix = new Mix(reelLength(lengths, fade));
  for (const [place, score] of scores.entries()) {
    score(
      new Take(mix, starts[place], lengths[place], fade),
      chordOfShot(place)
    );
  }
  return mix.toWav();
}

/** How long the trailer's last sounds take to die away, in seconds. */
const TRAILER_FADE_OUT = 2;

/**
 * The trailer's soundtrack, for its cut: each feature shot's sound laid
 * where the shot starts, on the chord of its place, as in the reel; over
 * the boss snippets the montage's two bars; and the end card's from where
 * the title dish cuts in, home on A minor, to the end of its hold.
 */
export function trailerSoundtrack(cut: TrailerCut): Buffer {
  const mix = new Mix(filmSeconds(cut.frames));
  const shotClips = cut.clips.filter((clip) => clip.part === 'shot');
  for (const [place, clip] of shotClips.entries()) {
    reelScore(clip.scene)(
      takeOf(mix, cut, clip.start, clipFrames(clip)),
      chordOfShot(place)
    );
  }
  const montage = trailerTake(mix, cut, 'boss');
  bossMontage(
    montage.take,
    cut.clips
      .filter((clip) => clip.part === 'boss')
      .map(({ scene, start, first, last }) => ({
        scene: sceneName(scene),
        at: filmSeconds(start - montage.start),
        first,
        last,
      }))
  );
  const card = trailerTake(mix, cut, 'end-card');
  endCard(card.take, A_MINOR, filmSeconds(cut.titleFrom - card.start));
  return mix.toWav();
}

/** A part of the trailer as a take of its mix, and the frame it starts on. */
function trailerTake(
  mix: Mix,
  cut: TrailerCut,
  part: TrailerPart
): { take: Take; start: number } {
  const { start, frames } = partOf(cut, part);
  return { take: takeOf(mix, cut, start, frames), start };
}

/**
 * The take of a stretch of the trailer, `frames` long from its frame
 * `start`. Where the clip after it cuts in hard, the take runs a fade
 * longer than its picture: its sound dies away over the cut, as a shot's
 * does under the fade to the next one. The trailer's last take dies away
 * more slowly, under the title.
 */
function takeOf(
  mix: Mix,
  cut: TrailerCut,
  start: number,
  frames: number
): Take {
  const end = start + frames;
  const next = cut.clips.find((clip) => clip.start === end);
  const ringsOver = next?.enters === 'cut' ? REEL_FADE : 0;
  return new Take(
    mix,
    filmSeconds(start),
    filmSeconds(frames) + ringsOver,
    end === cut.frames ? TRAILER_FADE_OUT : REEL_FADE
  );
}

/** The score of a shot of the reel; a film written for itself alone is refused. */
function reelScore(scene: string): ShotScore {
  const score = SHOT_SCORES.get(sceneName(scene));
  if (!score) {
    throw new Error(
      `the reel cannot play ${scene}: only the feature shots' soundtracks ` +
        'share its key and tempo (sound/score.ts)'
    );
  }
  return score;
}

function film(frames: number, compose: (mix: Mix) => void): Soundtrack {
  return {
    frames,
    fps: FPS,
    wav: () => {
      const mix = new Mix(filmSeconds(frames));
      compose(mix);
      return mix.toWav();
    },
  };
}

/** A shot's place in shots.json; one that is not in the reel plays on its first chord. */
function placeInReel(name: string): number {
  return Math.max(0, shots().reel.map(sceneName).indexOf(name));
}
