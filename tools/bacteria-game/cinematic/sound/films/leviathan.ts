/**
 * The leviathan reveal's sound: the deep's hush and slow sonar pings; far
 * below, a huge, slow heart and a moan that rises with the leviathan as its
 * theme swells; the stinger as it fills the frame, then the cryo pulse: a
 * bright, glassy shimmer and the frost crackling through orange as its cells
 * freeze, one after another.
 */
import { Mix, seededRandom } from '../../../promo-video/synth';
import { noiseFrom, scatter } from '../effects';
import { frameSeconds, Track } from '../take';
import {
  decay,
  glassy,
  hiss,
  oscillator,
  shaped,
  sizzle,
  slide,
  swell,
} from '../voices';
import {
  afterword,
  BOSS_ACTION_FRAMES,
  BOSS_FILM_FRAMES,
  bossHeart,
  D_MINOR,
  ping,
  stinger,
  theme,
} from './boss';

const SEED = 24;

/* The frames of blender/scenes/leviathan.py. */
/** `BEAT = 26`: a slow, huge heart. */
const BEAT = 26;
/** `RISES`: it starts rising at 40 and is nearly up at 96. */
const RISE = { from: 40, to: 96 };
/** `PULSE = 100`: the cryo pulse. */
export const PULSE = 100;
/** The frost freezes orange's cells for about 24 frames after the pulse. */
const FREEZES = { from: 102, to: 126 };
/** The sonar pings in the dark before it rises. */
const PINGS = [6, 24];

export const LEVIATHAN_FRAMES = BOSS_FILM_FRAMES;

export function leviathan(mix: Mix): void {
  const rnd = seededRandom(SEED);
  const noise = noiseFrom(rnd);
  const end = frameSeconds(LEVIATHAN_FRAMES);
  const rising = frameSeconds(RISE.from);
  const up = frameSeconds(RISE.to);
  const action = frameSeconds(BOSS_ACTION_FRAMES);

  mix.add(
    0,
    end,
    shaped(
      hiss(noise, () => 0.02),
      swell(1, end, 1)
    ),
    0,
    0.35
  );
  for (const frame of PINGS) {
    mix.add(frameSeconds(frame), 2.5, ping(D_MINOR[2] + 24, 2.2), 0.3, 0.035);
  }
  theme(mix, rising, action + 1, (share) => Math.min(1, share * 1.6));
  bossHeart(
    mix,
    RISE.from,
    BOSS_ACTION_FRAMES,
    BEAT,
    noise,
    (frame) =>
      0.7 + 0.8 * Math.min(1, (frame - RISE.from) / (RISE.to - RISE.from))
  );

  // the moan: a low voice gliding up as it rises
  mix.add(
    rising,
    end - rising,
    shaped(
      oscillator(slide(36, 62, up - rising), glassy),
      swell(1.5, end - rising, 1.2)
    ),
    -0.1,
    0.05
  );
  stinger(mix, up, noise, 2.0);
  afterword(mix, noise, BEAT);

  cryoPulse(mix, frameSeconds(PULSE), noise, rnd);
  for (const t of scatter(FREEZES.from, FREEZES.to, 1, rnd)) {
    mix.add(
      t,
      0.12,
      shaped(sizzle(noise, 0.5), decay(40)),
      rnd() * 1.4 - 0.7,
      0.18
    );
    if (rnd() < 0.3) {
      mix.add(
        t,
        0.8,
        ping(D_MINOR[Math.floor(rnd() * 3)] + 48, 5),
        rnd() * 1.4 - 0.7,
        0.015
      );
    }
  }
}

/** The cryo pulse, at that second: a bright, glassy chord high above the theme and the hiss of the frost bursting out. */
export function cryoPulse(
  track: Track,
  at: number,
  noise: () => number,
  rnd: () => number
): void {
  for (const note of [D_MINOR[0] + 36, D_MINOR[2] + 36, D_MINOR[1] + 48]) {
    track.add(
      at,
      3,
      shaped(
        oscillator(() => 440 * 2 ** ((note - 69) / 12), glassy),
        decay(1.1)
      ),
      rnd() * 0.8 - 0.4,
      0.03
    );
  }
  track.add(at, 1.6, shaped(sizzle(noise, 0.2), decay(2.5)), 0, 0.12);
}
