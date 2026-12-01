/**
 * The title dish's sound, the end card: the home chord under cells that
 * jostle, notes that climb it as the camera rises, and where the camera
 * stops above the dish the chord struck as bells, ringing out.
 *
 * The trailer holds the dish on under the game's name (`endCard`): there
 * the bells ring through the hold, and the name comes in on a note of its
 * own.
 */
import { seededRandom, Sound } from '../../../promo-video/synth';
import { noiseFrom, thump } from '../effects';
import {
  BEAT,
  blips,
  Chord,
  downbeat,
  FIRST_BAR,
  pad,
  ShotScore,
} from '../score';
import { frameSeconds, Take } from '../take';
import {
  Curve,
  decay,
  glassy,
  hiss,
  oscillator,
  pitch,
  shaped,
  warm,
} from '../voices';

const SEED = 97;

/* The frames of blender/scenes/title_dish.py. */
/** `RISE_START = 28`: the camera rises from the frame after it. */
const RISE_STARTS = 29;
/** `HOLD_START = 96`: the camera stands still from the frame after it. */
const HOLD_STARTS = 97;

const EIGHTH = BEAT / 2;
/** The pad carries this shot alone: its loudness at the opening and at the hold. */
const PAD_AT_OPENING = 1.2;
const PAD_AT_HOLD = 1.8;
/** The bells of the last chord: the chord an octave up, and its root above that. */
const BELL_OCTAVE = 12;
/** The bell the title comes in on: the chord's fifth, an octave above the last chord's bells. */
const TITLE_BELL = 2 * BELL_OCTAVE;
const TITLE_BELL_GAIN = 0.07;
/** How much of the pad is left when the end card goes dark: it makes way for the bells. */
const PAD_AT_THE_END = 0.35;

/** How the last chord is left to ring. */
interface Ringing {
  /** How fast the bells die away, by the factor e a second. */
  bellDecay: number;
  /** The share of the pad left under them, `t` seconds into the take. */
  padLeft: Curve;
}

/** In the film the bells are gone with it, a second after they are struck, over the pad as it is. */
const WITH_THE_FILM: Ringing = { bellDecay: 1.2, padLeft: () => 1 };
/** On the end card they ring through the hold: still a tenth as loud four and a half seconds on. */
const BELL_DECAY_HELD = 0.5;

export const titleDish: ShotScore = (take, chord) =>
  dishScore(take, chord, WITH_THE_FILM);

/**
 * The trailer's end card: the title dish's sound over a take that holds on
 * after the film. The bells ring through the hold, and `titleAt` seconds
 * in, where the game's name appears, a low note drops onto the bar line
 * under one more, higher bell; from there the pad sinks away under them.
 */
export function endCard(take: Take, chord: Chord, titleAt: number): void {
  const titleStands = take.seconds - titleAt;
  dishScore(take, chord, {
    bellDecay: BELL_DECAY_HELD,
    padLeft: (t) =>
      1 - (1 - PAD_AT_THE_END) * Math.max(0, (t - titleAt) / titleStands),
  });
  downbeat(take, titleAt, chord);
  take.add(
    titleAt,
    titleStands,
    bell(chord[2] + TITLE_BELL, BELL_DECAY_HELD),
    0,
    TITLE_BELL_GAIN
  );
}

/** The title dish's sound over a take, its last chord left to ring as `ringing` says. */
function dishScore(take: Take, chord: Chord, ringing: Ringing): void {
  const rnd = seededRandom(SEED);
  const hold = frameSeconds(HOLD_STARTS);
  const swelling: Curve = (t) =>
    PAD_AT_OPENING + (PAD_AT_HOLD - PAD_AT_OPENING) * Math.min(1, t / hold);

  pad(take, chord, 0, take.seconds, (t) => swelling(t) * ringing.padLeft(t));
  downbeat(take, 0, chord);
  blips(take, chord, rnd, FIRST_BAR, 0.5);
  climb(take, chord);
  lift(take, noiseFrom(rnd));
  lastChord(take, chord, ringing.bellDecay);
}

/** A struck bell on that note, dying away at `ring`. */
function bell(note: number, ring: number): Sound {
  return shaped(oscillator(pitch(note), glassy), decay(ring));
}

/** The camera rises: up the chord, a note per eighth, each a little louder. */
function climb(take: Take, chord: Chord): void {
  const first = Math.ceil(frameSeconds(RISE_STARTS) / EIGHTH);
  const last = Math.floor(frameSeconds(HOLD_STARTS) / EIGHTH);
  const steps = last - first;
  for (let step = 0; step < steps; step++) {
    const octaves = Math.floor(step / chord.length);
    const note = chord[step % chord.length] + 12 * octaves;
    take.add(
      (first + step) * EIGHTH,
      0.6,
      shaped(oscillator(pitch(note), warm), decay(5)),
      step % 2 ? 0.4 : -0.4,
      0.09 + (0.07 * step) / steps
    );
  }
}

/** Air under the rise: a hiss that opens until the camera stops. */
function lift(take: Take, noise: () => number): void {
  const from = frameSeconds(RISE_STARTS);
  const seconds = frameSeconds(HOLD_STARTS) - from;
  take.add(
    from,
    seconds,
    shaped(
      hiss(noise, (t) => 0.01 + 0.2 * (t / seconds) ** 2),
      (t) => (t / seconds) ** 2
    ),
    0,
    0.14
  );
}

/** The hold: the chord as bells over a low blow, ringing to the take's end. */
function lastChord(take: Take, chord: Chord, bellDecay: number): void {
  const at = frameSeconds(HOLD_STARTS);
  const ringing = take.seconds - at;
  thump(take, at, 0.55);
  const bells = [...chord, chord[0] + 12].map((note) => note + BELL_OCTAVE);
  for (const [k, note] of bells.entries()) {
    take.add(at, ringing, bell(note, bellDecay), (k - 1.5) * 0.4, 0.09);
  }
}
