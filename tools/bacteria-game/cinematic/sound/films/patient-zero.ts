/**
 * The patient zero reveal's sound: a still ward, one heartbeat and a thin,
 * high tone; the cell divides, first now and then, then in a rush of blips
 * that climbs as the theme swells; the stinger hits as the phages fall, each
 * whistling down and touching with a ping, and every orange cell they strike
 * slides up as it turns to the boss.
 */
import { Mix, seededRandom } from '../../../promo-video/synth';
import { noiseFrom, scatter, turn } from '../effects';
import { blip } from '../score';
import { frameSeconds, Track } from '../take';
import { oscillator, pitch, shaped, swell, warm } from '../voices';
import {
  afterword,
  BOSS_ACTION_FRAMES,
  BOSS_FILM_FRAMES,
  bossHeart,
  D_MINOR,
  ping,
  stinger,
  theme,
  whistle,
} from './boss';

const SEED = 17;

/* The frames of blender/scenes/patient_zero.py. */
/** `BEAT = 20`: patient zero's heart. */
const BEAT = 20;
/** `DIVIDE = (34, 80)`: it divides. */
export const DIVIDE = { from: 34, to: 80 };
/** The phages touch down from about here (`FALL.frames` before the strike's wave reaches their cells). */
const PHAGES_LAND = { from: 90, to: 104 };
/** `STRIKE_FRAME = 100`: the strike's wave turns orange's cells, outwards for about 12 frames. */
const STRIKE = { from: 100, to: 124 };
const PHAGES = 9;

export const PATIENT_ZERO_FRAMES = BOSS_FILM_FRAMES;

/** How loud a dividing cell blips in the reveal, under its theme. */
const DIVISION_GAIN = 0.04;

/**
 * Patient zero divides: over the film's frames `from` to `to` a blip per
 * new cell, rare at first, then a rush, climbing an octave over the whole
 * of its division. Laid `shift` seconds from where the film has them.
 */
export function division(
  track: Track,
  { from, to }: { from: number; to: number },
  rnd: () => number,
  shift = 0,
  gain = DIVISION_GAIN
): void {
  const starts = frameSeconds(DIVIDE.from);
  for (const t of scatter(from, to, 2, rnd)) {
    const share = (t - starts) / (frameSeconds(DIVIDE.to) - starts);
    if (rnd() < 0.35 + 0.65 * share) {
      blip(
        track,
        t + shift,
        D_MINOR[Math.floor(rnd() * 3)] + 12 + Math.round(share * 12),
        rnd() * 1.4 - 0.7,
        gain
      );
    }
  }
}

export function patientZero(mix: Mix): void {
  const rnd = seededRandom(SEED);
  const noise = noiseFrom(rnd);
  const end = frameSeconds(PATIENT_ZERO_FRAMES);
  const quiet = frameSeconds(DIVIDE.from);
  const action = frameSeconds(BOSS_ACTION_FRAMES);

  mix.add(
    0,
    quiet + 1,
    shaped(oscillator(pitch(D_MINOR[2] + 36)), swell(1, quiet + 1, 1)),
    0.2,
    0.008
  );
  theme(mix, quiet, action + 1, (share) => Math.min(1, share * 1.8));
  bossHeart(mix, 1, BOSS_ACTION_FRAMES, BEAT, noise, (frame) =>
    frame < DIVIDE.from ? 0.9 : 0.6
  );

  division(mix, DIVIDE, rnd);
  stinger(mix, frameSeconds(PHAGES_LAND.from), noise);
  afterword(mix, noise, BEAT);

  for (let k = 0; k < PHAGES; k++) {
    const touch =
      PHAGES_LAND.from +
      ((PHAGES_LAND.to - PHAGES_LAND.from) * k) / (PHAGES - 1);
    const [at, seconds, fall] = whistle(
      frameSeconds(touch - 10),
      10 / 24,
      2200,
      900
    );
    const pan = rnd() * 1.2 - 0.6;
    mix.add(at, seconds, fall, pan, 0.025);
    mix.add(
      frameSeconds(touch),
      0.6,
      ping(D_MINOR[0] + 36 + Math.floor(rnd() * 3) * 3),
      pan,
      0.04
    );
  }
  for (const t of scatter(STRIKE.from, STRIKE.to, 1.2, rnd)) {
    turn(mix, t, D_MINOR, 'blue', rnd);
  }
  mix.add(
    frameSeconds(STRIKE.from),
    end - frameSeconds(STRIKE.from),
    shaped(
      oscillator(pitch(D_MINOR[0] - 12), warm),
      swell(0.3, end - frameSeconds(STRIKE.from), 1)
    ),
    0,
    0.08
  );
}
