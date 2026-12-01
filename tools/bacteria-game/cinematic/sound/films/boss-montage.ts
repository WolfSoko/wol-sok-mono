/**
 * The trailer's boss montage: two bars in D minor, the key of the boss
 * reveals and the fourth degree of the feature shots' A minor, so it leads
 * from the heartbeat's E minor home to the end card's A minor.
 *
 * It opens on the stinger the bosses are revealed on, its noise rising over
 * the end of the shot before; the bosses' theme runs under a kick on every
 * beat; a hit lands on the beat of every cut; and each boss's snippet has
 * the sound of what it shows, where the snippet's frames show it.
 */
import { seededRandom } from '../../../promo-video/synth';
import { hit, noiseFrom, thump } from '../effects';
import { bassline, BEAT, BOTH_BARS, hats, kicks, SHOT_BEATS } from '../score';
import { frameSeconds, Take } from '../take';
import { decay, hiss, shaped } from '../voices';
import { D_MINOR, stinger, theme } from './boss';
import { cryoPulse, PULSE } from './leviathan';
import { bombFlight, LANDS, THROW } from './meltdown';
import { DIVIDE, division } from './patient-zero';

const SEED = 161724;

/** A boss's snippet in the montage: the frames `first` to `last` of its film, from `at` seconds into the montage. */
export interface Snippet {
  /** The film's name, as `sceneName()` gives it. */
  scene: string;
  at: number;
  first: number;
  last: number;
}

/** How long the stinger's noise rises before the montage: the last two beats of the shot ahead of it. */
const RISE = 2 * BEAT;
/** The stinger's own blow carries the first beat; the kick comes in on the second. */
const KICKS = { from: 1, to: SHOT_BEATS };
/** A cut's hit, against the stinger's: it marks the beat, it does not reveal. */
const CUT_WEIGHT = 0.8;
/** The division's blips against the reveal's: here they sound over drums. */
const DIVISION_GAIN = 0.08;
/** The toxin cloud, short: a dull burst of hiss to the left, where it lands, gone before the cut. */
const CLOUD = { seconds: 0.5, openness: 0.08, decay: 7, pan: -0.4, gain: 0.3 };

/** The montage's seeded chance, and the noise drawn from it. */
interface Chance {
  rnd: () => number;
  noise: () => number;
}

/** What a boss's snippet sounds like: laid where its frames show it. */
type Signature = (take: Take, snippet: Snippet, chance: Chance) => void;

const SIGNATURES = new Map<string, Signature>([
  ['meltdown', toxinBomb],
  ['patient-zero', dividing],
  ['leviathan', frost],
]);

/** Lays the montage's sound over its take, for those snippets in their order. */
export function bossMontage(take: Take, snippets: Snippet[]): void {
  const signatures = snippets.map(signatureOf);
  const rnd = seededRandom(SEED);
  const noise = noiseFrom(rnd);

  theme(take, 0, take.seconds, () => 1);
  kicks(take, KICKS);
  bassline(take, D_MINOR, BOTH_BARS);
  hats(take, noise, BOTH_BARS);
  stinger(take, 0, noise, RISE);
  for (const [k, snippet] of snippets.entries()) {
    if (k > 0) {
      hit(take, beatNearest(snippet.at), noise, CUT_WEIGHT);
    }
    signatures[k](take, snippet, { rnd, noise });
  }
}

/** A boss the montage has no sound for is refused, not left to the drums alone. */
function signatureOf({ scene }: Snippet): Signature {
  const signature = SIGNATURES.get(scene);
  if (!signature) {
    throw new Error(
      `the boss montage has no sound for ${scene}: give its snippet one in ` +
        'tools/bacteria-game/cinematic/sound/films/boss-montage.ts'
    );
  }
  return signature;
}

/**
 * The beat a cut belongs to. The picture cuts on a frame, half a frame from
 * the beat at most; its hit lands on the beat itself, with the kick.
 */
function beatNearest(seconds: number): number {
  return Math.round(seconds / BEAT) * BEAT;
}

/** How far a snippet's sounds are laid from where its film has them, in seconds. */
function shiftOf(snippet: Snippet): number {
  return snippet.at - frameSeconds(snippet.first);
}

/** Whether a snippet shows that frame of its film. */
function shows(snippet: Snippet, frame: number): boolean {
  return frame >= snippet.first && frame <= snippet.last;
}

/** Meltdown: the bomb whistles over and bursts into its cloud. */
function toxinBomb(take: Take, snippet: Snippet, { noise }: Chance): void {
  if (!shows(snippet, THROW) || !shows(snippet, LANDS)) {
    return;
  }
  const shift = shiftOf(snippet);
  const lands = frameSeconds(LANDS) + shift;
  bombFlight(take, frameSeconds(THROW) + shift, lands);
  thump(take, lands);
  take.add(
    lands,
    CLOUD.seconds,
    shaped(
      hiss(noise, () => CLOUD.openness),
      decay(CLOUD.decay)
    ),
    CLOUD.pan,
    CLOUD.gain
  );
}

/** Patient zero: a blip per cell it divides into, over the frames the snippet shows of that. */
function dividing(take: Take, snippet: Snippet, { rnd }: Chance): void {
  const from = Math.max(snippet.first, DIVIDE.from);
  const to = Math.min(snippet.last, DIVIDE.to);
  division(take, { from, to }, rnd, shiftOf(snippet), DIVISION_GAIN);
}

/** Leviathan: its cryo pulse. */
function frost(take: Take, snippet: Snippet, { rnd, noise }: Chance): void {
  if (shows(snippet, PULSE)) {
    cryoPulse(take, frameSeconds(PULSE) + shiftOf(snippet), noise, rnd);
  }
}
