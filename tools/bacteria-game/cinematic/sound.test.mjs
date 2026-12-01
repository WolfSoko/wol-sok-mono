/**
 * The films' soundtracks: every film has one, of the film's length, never
 * silent and the same on every run; the reel's starts every shot on a bar
 * line of the music and runs through the cuts; and the trailer's runs as
 * long as its picture, through the boss montage and the end card's hold.
 * Run by `npx nx test tools` from the workspace root.
 *
 * The sound modules are loaded through tsx, as the tools run them: they
 * build on the promo videos' synthesiser (../promo-video/synth.ts), which is
 * written for tsx, not for Node's type stripping.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { require as requireWithTsx } from 'tsx/cjs/api';
import { REEL_FADE, reelLength, reelStarts } from './reel-cut.ts';
import { DEFAULT_SCENE, sceneFrames, shots } from './scenes.ts';
import { partOf, trailerCut } from './trailer-cut.ts';

/**
 * @typedef {{ frames: number, fps: number, wav: () => Buffer }} Soundtrack
 * @typedef {ReturnType<typeof trailerCut>} TrailerCut
 * @type {{
 *   soundtrackOf: (scene: string) => Soundtrack,
 *   reelSoundtrack: (scenes: string[], lengths: number[]) => Buffer,
 *   trailerSoundtrack: (cut: TrailerCut) => Buffer,
 * }}
 */
const { soundtrackOf, reelSoundtrack, trailerSoundtrack } = requireWithTsx(
  './sound/soundtracks.ts',
  import.meta.url
);
/** @type {{ SHOT_SPACING: number, BAR: number }} */
const { SHOT_SPACING, BAR } = requireWithTsx(
  './sound/score.ts',
  import.meta.url
);

const RATE = 44100;
const WAV_HEADER = 44;
const BYTES_PER_SAMPLE = 4;
/** Half a second: no stretch of that length may be silent. */
const STRETCH = RATE / 2;
/** A stretch quieter than this (dBFS, RMS) counts as silent. */
const SILENCE = -40;

/**
 * Every film with a scene script: the shots of the reel and the films the
 * game plays, the first cinematic and the boss reveals among them.
 */
const FILMS = [...new Set([...shots().reel, ...shots().game])];

/** Each film's soundtrack, synthesised once for all tests. */
const wavs = new Map(FILMS.map((scene) => [scene, soundtrackOf(scene).wav()]));

function samples(wav) {
  return (wav.length - WAV_HEADER) / BYTES_PER_SAMPLE;
}

/** The level (dBFS, RMS over both channels) of each stretch of a WAV. */
function levels(wav) {
  const result = [];
  for (let start = 0; start < samples(wav); start += STRETCH) {
    const end = Math.min(samples(wav), start + STRETCH);
    let squares = 0;
    for (let i = start; i < end; i++) {
      const at = WAV_HEADER + i * BYTES_PER_SAMPLE;
      const left = wav.readInt16LE(at) / 32768;
      const right = wav.readInt16LE(at + 2) / 32768;
      squares += (left * left + right * right) / 2;
    }
    result.push(10 * Math.log10(squares / (end - start)));
  }
  return result;
}

/** Fails for a stretch that is silent; the last one fades out and is left out. */
function assertNeverSilent(wav, name) {
  for (const [k, level] of levels(wav).slice(0, -1).entries()) {
    assert.ok(
      level > SILENCE,
      `${name} is silent from ${k / 2} s: ${level.toFixed(0)} dBFS`
    );
  }
}

void describe('the soundtracks of the films', () => {
  void it('every shot of the reel and every film of the game has one', () => {
    for (const scene of FILMS) {
      assert.doesNotThrow(() => soundtrackOf(scene), scene);
    }
  });

  void it('a scene without a soundtrack is refused, not left silent', () => {
    assert.throws(() => soundtrackOf('no_such_scene'), /no soundtrack/);
  });

  void it('a soundtrack has the length of the film its scene script builds', () => {
    for (const scene of FILMS) {
      const { frames, fps } = soundtrackOf(scene);
      assert.equal(frames, sceneFrames(scene), scene);
      assert.equal(samples(wavs.get(scene)), (frames / fps) * RATE, scene);
    }
  });

  void it('no stretch of a soundtrack is silent', () => {
    for (const scene of FILMS) {
      assertNeverSilent(wavs.get(scene), scene);
    }
  });

  void it('a soundtrack is the same on every run', () => {
    for (const scene of FILMS) {
      assert.ok(soundtrackOf(scene).wav().equals(wavs.get(scene)), scene);
    }
  });
});

void describe("the reel's soundtrack", () => {
  const scenes = shots().reel;
  const lengths = scenes.map((scene) => {
    const { frames, fps } = soundtrackOf(scene);
    return frames / fps;
  });

  void it('every shot starts on a bar line of the music', () => {
    assert.equal(SHOT_SPACING % BAR, 0);
    for (const start of reelStarts(lengths, REEL_FADE)) {
      assert.equal(start % SHOT_SPACING, 0);
    }
  });

  void it('it runs as long as its films cut together, and through the cut', () => {
    // Two shots hold a cut; all six would only take longer to synthesise.
    const [cutScenes, cutLengths] = [scenes.slice(0, 2), lengths.slice(0, 2)];
    const wav = reelSoundtrack(cutScenes, cutLengths);
    assert.equal(samples(wav), reelLength(cutLengths, REEL_FADE) * RATE);
    assertNeverSilent(wav, 'the reel');
  });

  void it('a film that is no shot of the reel has no place in it', () => {
    assert.throws(
      () => reelSoundtrack([...scenes, DEFAULT_SCENE], [...lengths, 5]),
      /the reel cannot play/
    );
  });
});

void describe("the trailer's soundtrack", () => {
  const { trailer } = shots();
  const { fps } = soundtrackOf(trailer.endCard.scene);
  const fadeFrames = REEL_FADE * fps;
  const cut = trailerCut(trailer, sceneFrames, fadeFrames);
  const wav = trailerSoundtrack(cut);

  void it('runs as long as the picture, the end card held on', () => {
    assert.equal(samples(wav), (cut.frames / fps) * RATE);
  });

  void it('is never silent: not over the bosses, not while the title stands', () => {
    assertNeverSilent(wav, 'the trailer');
  });

  void it('is the same on every run', () => {
    assert.ok(trailerSoundtrack(cut).equals(wav));
  });

  void it('plays the bosses for two bars, from one bar line to the next', () => {
    const { start, frames } = partOf(cut, 'boss');
    assert.equal(frames / fps, SHOT_SPACING);
    assert.equal((start / fps) % SHOT_SPACING, 0);
    assert.equal((partOf(cut, 'end-card').start / fps) % SHOT_SPACING, 0);
  });

  void it('a boss the montage has no sound for is refused', () => {
    const [boss, ...others] = trailer.bosses;
    // A film long enough for the snippet, but no boss reveal.
    const stranger = { ...boss, scene: DEFAULT_SCENE };
    assert.throws(
      () =>
        trailerSoundtrack(
          trailerCut(
            { ...trailer, bosses: [stranger, ...others] },
            sceneFrames,
            fadeFrames
          )
        ),
      /no sound for bacteria-fight/
    );
  });

  void it('a shot that is no feature shot has no place in it', () => {
    assert.throws(
      () =>
        trailerSoundtrack(
          trailerCut(
            { ...trailer, shots: [DEFAULT_SCENE] },
            sceneFrames,
            fadeFrames
          )
        ),
      /the reel cannot play/
    );
  });
});
