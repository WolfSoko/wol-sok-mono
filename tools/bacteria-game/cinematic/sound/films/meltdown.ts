/**
 * The meltdown reveal's sound: the reactor's alarm blares with its lamps,
 * the boss's heart thuds in the heat and its theme swells as it grows; the
 * stinger hits as it turns on orange, the toxin bomb whistles over, bursts
 * into a hissing cloud, orange boosts away and its caught cells wither in
 * falling blips.
 */
import { Mix, seededRandom } from '../../../promo-video/synth';
import { boost, hit, noiseFrom, scatter } from '../effects';
import { frameSeconds, Track } from '../take';
import { decay, hiss, oscillator, shaped, slide, swell } from '../voices';
import {
  afterword,
  BOSS_ACTION_FRAMES,
  BOSS_FILM_FRAMES,
  bossHeart,
  D_MINOR,
  stinger,
  theme,
  whistle,
} from './boss';

const SEED = 16;

/* The frames of blender/scenes/meltdown.py. */
/** `BEAT = 20`: the boss's heart, from frame 1. */
const BEAT = 20;
/** `FEED = (30, 84)`: the seed drinks the heat and swells. */
const FEED = { from: 30, to: 84 };
/** `THROW, LANDS = 90, 104`: the bomb's flight. */
export const THROW = 90;
export const LANDS = 104;
/** The warning lamps switch every 12 frames (`f // 12` in `reactor()`), lamp 2 on first. */
const LAMP_FRAMES = 12;
/** The orange cells in the cloud wither until about here. */
const WITHERED = 136;

export const MELTDOWN_FRAMES = BOSS_FILM_FRAMES;

export function meltdown(mix: Mix): void {
  const rnd = seededRandom(SEED);
  const noise = noiseFrom(rnd);
  const end = frameSeconds(MELTDOWN_FRAMES);
  const action = frameSeconds(BOSS_ACTION_FRAMES);

  theme(mix, 0, action + 1, (share) =>
    Math.min(
      1,
      Math.max(
        0,
        (share * (BOSS_ACTION_FRAMES + 24) - FEED.from) / (FEED.to - FEED.from)
      )
    )
  );
  bossHeart(
    mix,
    1,
    BOSS_ACTION_FRAMES,
    BEAT,
    noise,
    (frame) => 0.6 + 0.6 * Math.min(1, frame / FEED.to)
  );
  alarm(mix);
  afterword(mix, noise, BEAT);
  stinger(mix, frameSeconds(FEED.to), noise);

  bombFlight(mix, frameSeconds(THROW), frameSeconds(LANDS));
  hit(mix, frameSeconds(LANDS), noise, 1.1);
  mix.add(
    frameSeconds(LANDS),
    end - frameSeconds(LANDS),
    shaped(
      hiss(noise, () => 0.08),
      swell(0.1, 3, 1.5)
    ),
    -0.4,
    0.3
  );
  boost(mix, frameSeconds(LANDS + 1), 1.5, noise, 180);
  for (const t of scatter(LANDS + 3, WITHERED, 2, rnd)) {
    const note = D_MINOR[Math.floor(rnd() * 3)] + 24;
    const from = 440 * 2 ** ((note - 69) / 12);
    mix.add(
      t,
      0.3,
      shaped(oscillator(slide(from, from / 2, 0.3)), decay(9)),
      rnd() * 0.8 - 0.8,
      0.05
    );
  }
}

/** The toxin bomb's flight: a whistle that falls from the second it is thrown to the second it lands. */
export function bombFlight(track: Track, thrown: number, lands: number): void {
  const [at, seconds, fall] = whistle(thrown, lands - thrown, 1400, 300);
  track.add(at, seconds, fall, -0.3, 0.06);
}

/** The reactor's alarm: a two-tone blare while a lamp is on, every other 12 frames. */
function alarm(mix: Mix): void {
  for (let frame = 1; frame < MELTDOWN_FRAMES; frame += 2 * LAMP_FRAMES) {
    const at = frameSeconds(frame + LAMP_FRAMES);
    const seconds = LAMP_FRAMES / 24;
    for (const [hz, pan] of [
      [660, -0.5],
      [495, 0.5],
    ] as const) {
      mix.add(
        at,
        seconds,
        shaped(
          oscillator(
            () => hz,
            (p) => (Math.sin(p) > 0 ? 0.5 : -0.5)
          ),
          swell(0.02, seconds, 0.05)
        ),
        pan,
        0.022
      );
    }
  }
}
