/**
 * What the three boss reveals share: a boss's theme in D minor, the key of
 * the game's boss fights, under its own heart, and the stinger it is revealed
 * on. Each reveal (meltdown.ts, patient-zero.ts, leviathan.ts) lays its own
 * effects over them, at the frames of its scene script.
 */
import { kick } from '../../../promo-video/short/short-audio';
import { Mix, Sound } from '../../../promo-video/synth';
import { heartbeat } from '../effects';
import { Chord, pad } from '../score';
import { FPS, frameSeconds } from '../take';
import {
  decay,
  glassy,
  hiss,
  oscillator,
  pitch,
  shaped,
  slide,
  swell,
  warm,
} from '../voices';

/** Every boss reveal: 6 seconds, `END = 144` of its scene script. */
export const BOSS_FILM_FRAMES = 144;
/** D minor: the boss's chord, a fifth under the feature shots' A minor. */
export const D_MINOR: Chord = [50, 53, 57];

/**
 * The boss's theme from `from` to `to` seconds: the chord's root and fifth
 * two octaves down, swelling as the boss grows (`growth` from 0 to 1 over
 * that time), and a dark pad an octave under the chord.
 */
export function theme(
  mix: Mix,
  from: number,
  to: number,
  growth: (share: number) => number
): void {
  const seconds = to - from;
  const loudness = (t: number) => 0.3 + 0.7 * growth(t / seconds);
  for (const [note, pan] of [
    [D_MINOR[0] - 24, -0.2],
    [D_MINOR[2] - 24, 0.2],
  ] as const) {
    mix.add(
      from,
      seconds,
      shaped(oscillator(pitch(note), warm), loudness, swell(1.2, seconds, 1)),
      pan,
      0.09
    );
  }
  const low: Chord = [D_MINOR[0] - 12, D_MINOR[1] - 12, D_MINOR[2] - 12];
  pad(mix, low, from, seconds, (t) => 0.6 + 1.2 * growth(t / seconds));
}

/** The boss's heart: a beat every `beatFrames` frames from `first` to `last`, louder with `gain(frame)`. */
export function bossHeart(
  mix: Mix,
  first: number,
  last: number,
  beatFrames: number,
  noise: () => number,
  gain: (frame: number) => number
): void {
  for (let frame = first; frame <= last; frame += beatFrames) {
    heartbeat(
      mix,
      frameSeconds(frame),
      beatFrames / FPS,
      noise,
      0,
      gain(frame)
    );
  }
}

/** The boss shows itself at `at` seconds: noise rising into a deep hit and a low, dissonant brass stab. */
export function stinger(
  mix: Mix,
  at: number,
  noise: () => number,
  lead = 1.5
): void {
  const rising = hiss(noise, (t) => 0.01 + 0.25 * (t / lead) ** 2);
  mix.add(
    at - lead,
    lead,
    shaped(rising, (t) => (t / lead) ** 3),
    0,
    0.4
  );
  mix.add(at, 1.4, kick(140, 28, 2.6), 0, 0.85);
  mix.add(
    at,
    2.4,
    shaped(
      hiss(noise, () => 0.35),
      decay(1.6)
    ),
    0,
    0.25
  );
  for (const note of [D_MINOR[0] - 12, D_MINOR[0] - 11, D_MINOR[2] - 12]) {
    mix.add(
      at,
      3,
      shaped(oscillator(pitch(note), brass), swell(0.04, 3, 2.4)),
      0,
      0.05
    );
  }
}

/** A saw-like tone with the edge taken off: the stinger's brass. */
function brass(phase: number): number {
  let value = 0;
  for (let k = 1; k <= 6; k++) {
    value += Math.sin(k * phase) / k;
  }
  return value * 0.6;
}

/** Something thrown or falling: a whistle sliding down from `from` to `to` Hz over `seconds`. */
export function whistle(
  at: number,
  seconds: number,
  from: number,
  to: number
): [number, number, Sound] {
  return [
    at,
    seconds,
    shaped(oscillator(slide(from, to, seconds)), swell(0.05, seconds, 0.1)),
  ];
}

/** A bright, glassy ping: ice, sonar, a phage touching down. */
export function ping(midi: number, ring = 6): Sound {
  return shaped(oscillator(pitch(midi), glassy), decay(ring));
}
