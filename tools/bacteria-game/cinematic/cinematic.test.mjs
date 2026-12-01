/**
 * The cinematic's tools: scene names and paths, the shots of the reel and
 * how the reel is cut, clips and how a cut of them is joined, and the
 * trailer shots.json describes (the films' soundtracks: sound.test.mjs).
 * Run by `npx nx test tools` from the workspace root.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  clipFrames,
  clipStarts,
  crossfades,
  cutFrames,
  joinedClips,
  REEL_FADE,
  reelLength,
  reelStarts,
} from './reel-cut.ts';
import { sceneFrames, sceneName, sceneScript, shots } from './scenes.ts';
import { partOf, TITLE_FADE_SECONDS, trailerCut } from './trailer-cut.ts';

/** `stage.reset()` in blender/microbe_kit/stage.py: every film runs at 24 frames a second. */
const FPS = 24;
const FADE_FRAMES = REEL_FADE * FPS;
/** The beats from one part of the trailer to the next: two bars of four (sound/score.ts). */
const BEATS = 8;

void describe('the cinematic tools', () => {
  void it('a scene is named after its script, with dashes', () => {
    assert.equal(sceneName('blender/scenes/dish_duel.py'), 'dish-duel');
    assert.equal(sceneName('dist/title-dish/title_dish.blend'), 'title-dish');
  });

  void it('a scene script is found by name and refused when missing', () => {
    assert.ok(existsSync(sceneScript('bacteria_fight')));
    assert.throws(() => sceneScript('no_such_scene'), /no scene script/);
  });

  void it('a film has the frames its scene script ends on', () => {
    assert.equal(sceneFrames('dish_duel'), 120);
    assert.equal(sceneFrames('meltdown'), 204);
  });

  void it('every shot of the reel has a scene script', () => {
    const { reel } = shots();
    assert.ok(reel.length >= 2);
    assert.equal(new Set(reel).size, reel.length);
    for (const scene of reel) {
      assert.ok(existsSync(sceneScript(scene)), scene);
    }
  });

  void it('each film fades into the next before the one running ends', () => {
    assert.equal(
      crossfades([5, 5, 4], 0.5),
      '[0:v][1:v]xfade=transition=fade:duration=0.5:offset=4.500[v1];' +
        '[v1][2:v]xfade=transition=fade:duration=0.5:offset=9.000[v2]'
    );
  });

  void it('a single film needs no fade', () => {
    assert.equal(crossfades([5], 0.5), '');
  });

  void it('a film starts in the reel one fade before the one running ends', () => {
    assert.deepEqual(reelStarts([5, 5, 4], 0.5), [0, 4.5, 9]);
    assert.equal(reelLength([5, 5, 4], 0.5), 13);
    assert.deepEqual(reelStarts([5], 0.5), [0]);
  });

  void it('each fade begins where the film fading in starts', () => {
    const lengths = [5, 13.25, 4, 5];
    const offsets = [...crossfades(lengths, 0.5).matchAll(/offset=([\d.]+)/g)];
    assert.deepEqual(
      offsets.map((offset) => Number(offset[1])),
      reelStarts(lengths, 0.5).slice(1)
    );
  });
});

void describe('a cut of clips', () => {
  const shot = { first: 1, last: 48, enters: 'fade' };
  const fadedIn = { first: 1, last: 36, enters: 'fade' };
  const snippet = { first: 69, last: 109, enters: 'cut' };
  const held = {
    first: 1,
    last: 120,
    enters: 'cut',
    hold: { from: 97, frames: 96 },
  };

  void it('a clip runs from its first frame to its last, and on through its hold', () => {
    assert.equal(clipFrames(shot), 48);
    assert.equal(clipFrames(snippet), 41);
    assert.equal(clipFrames(held), 120 + 96);
  });

  void it('a clip fades in a fade before the one ahead ends, and cuts in right at its end', () => {
    const clips = [shot, fadedIn, snippet, held];
    assert.deepEqual(clipStarts(clips, 12), [0, 36, 72, 113]);
    assert.equal(cutFrames(clips, 12), 113 + 216);
    assert.deepEqual(clipStarts([shot], 12), [0]);
    assert.equal(cutFrames([shot], 12), 48);
  });

  void it('each clip is trimmed to its frames, then faded or cut onto what is cut so far', () => {
    assert.equal(
      joinedClips([shot, fadedIn, snippet], 12, 24),
      [
        '[0:v]trim=start_frame=0:end_frame=48,setpts=PTS-STARTPTS,settb=AVTB[c0]',
        '[1:v]trim=start_frame=0:end_frame=36,setpts=PTS-STARTPTS,settb=AVTB[c1]',
        '[2:v]trim=start_frame=68:end_frame=109,setpts=PTS-STARTPTS,settb=AVTB[c2]',
        '[c0][c1]xfade=transition=fade:duration=0.5:offset=1.500[j1]',
        '[j1][c2]concat=n=2:v=1:a=0,settb=AVTB[j2]',
        '[j2]null[cut]',
      ].join(';')
    );
  });

  void it('a single clip is the cut', () => {
    assert.equal(
      joinedClips([snippet], 12, 24),
      '[0:v]trim=start_frame=68:end_frame=109,setpts=PTS-STARTPTS,settb=AVTB[c0];' +
        '[c0]null[cut]'
    );
  });

  void it('a hold plays the still frames back and forth until it is over', () => {
    // 119 down to 97, then 98 up to 120: 46 frames a swing, 96 are two and a bit.
    assert.equal(
      joinedClips([held], 12, 24),
      [
        '[0:v]split=3[shown0][back0][forth0]',
        '[shown0]trim=start_frame=0:end_frame=120,setpts=PTS-STARTPTS,settb=AVTB[body0]',
        '[back0]trim=start_frame=96:end_frame=119,setpts=PTS-STARTPTS,reverse[gone0]',
        '[forth0]trim=start_frame=97:end_frame=120,setpts=PTS-STARTPTS[come0]',
        '[gone0][come0]concat=n=2:v=1:a=0,loop=loop=2:size=46:start=0,' +
          'trim=end_frame=96,setpts=PTS-STARTPTS,settb=AVTB[held0]',
        '[body0][held0]concat=n=2:v=1:a=0,settb=AVTB[c0]',
        '[c0]null[cut]',
      ].join(';')
    );
  });
});

void describe('the trailer', () => {
  const { trailer, reel } = shots();
  const cut = trailerCut(trailer, sceneFrames, FADE_FRAMES);
  /** From one part's start to the next: a shot's length less the fade, two bars of the music. */
  const spacing = sceneFrames(trailer.shots[0]) - FADE_FRAMES;
  const clipsOf = (part) => cut.clips.filter((clip) => clip.part === part);

  void it('opens with shots of the reel in its order: each keeps the chord of its place', () => {
    assert.ok(trailer.shots.length >= 1);
    assert.deepEqual(trailer.shots, reel.slice(0, trailer.shots.length));
  });

  void it('names only scenes that have a script, and only frames their films have', () => {
    const { bosses, endCard } = trailer;
    for (const { scene, from, to, shows } of bosses) {
      assert.ok(existsSync(sceneScript(scene)), scene);
      assert.ok(1 <= from && from <= to && to <= sceneFrames(scene), scene);
      assert.ok(shows.length > 0, `${scene}: what do its frames show?`);
    }
    assert.equal(new Set(bosses.map(({ scene }) => scene)).size, bosses.length);
    assert.ok(existsSync(sceneScript(endCard.scene)));
    assert.ok(endCard.stillFrom < sceneFrames(endCard.scene));
  });

  void it('fades from shot to shot, and cuts hard into the bosses, between them and to the end card', () => {
    assert.deepEqual(
      cut.clips.map(({ scene, part, enters }) => [scene, part, enters]),
      [
        ...trailer.shots.map((scene) => [scene, 'shot', 'fade']),
        ...trailer.bosses.map(({ scene }) => [scene, 'boss', 'cut']),
        [trailer.endCard.scene, 'end-card', 'cut'],
      ]
    );
  });

  void it('starts every shot, the montage and the end card on a bar line of the music', () => {
    const starts = [
      ...clipsOf('shot').map((clip) => clip.start),
      partOf(cut, 'boss').start,
      partOf(cut, 'end-card').start,
    ];
    assert.deepEqual(
      starts,
      starts.map((_, part) => part * spacing)
    );
  });

  void it('cuts the last shot off where it would begin to fade, for the bosses to cut in', () => {
    const shotClips = clipsOf('shot');
    for (const [k, clip] of shotClips.entries()) {
      const whole = sceneFrames(clip.scene);
      const cutOff = k === shotClips.length - 1;
      assert.equal(clipFrames(clip), cutOff ? whole - FADE_FRAMES : whole);
    }
  });

  void it('gives the bosses two bars, each cut within half a frame of a beat', () => {
    const montage = partOf(cut, 'boss');
    assert.equal(montage.frames, spacing);
    for (const clip of clipsOf('boss')) {
      // Counted in whole numbers, eighths of a frame: a beat is no whole number of frames.
      const pastBeat = ((clip.start - montage.start) * BEATS) % spacing;
      const offBeat = Math.min(pastBeat, spacing - pastBeat);
      assert.ok(
        offBeat <= BEATS / 2,
        `${clip.scene} cuts in ${offBeat / BEATS} frames off the beat`
      );
    }
  });

  void it('takes its boss snippets as shots.json names them', () => {
    assert.deepEqual(
      clipsOf('boss').map(({ scene, first, last }) => ({ scene, first, last })),
      trailer.bosses.map(({ scene, from, to }) => ({
        scene,
        first: from,
        last: to,
      }))
    );
  });

  void it('holds the end card on from where its camera stands still', () => {
    const { endCard } = trailer;
    const [card] = clipsOf('end-card');
    const stands = /^RISE_START, HOLD_START = \d+, (\d+)$/m.exec(
      readFileSync(sceneScript(endCard.scene), 'utf8')
    );
    assert.ok(stands, `${endCard.scene} names no HOLD_START`);
    // The camera's last move ends on HOLD_START: it stands still from the frame after.
    assert.equal(endCard.stillFrom, Number(stands[1]) + 1);
    assert.deepEqual(card.hold, {
      from: endCard.stillFrom,
      frames: endCard.holdFrames,
    });
    assert.equal(
      clipFrames(card),
      sceneFrames(endCard.scene) + endCard.holdFrames
    );
  });

  void it('brings the title in on a bar line, once the camera stands still: four to five seconds on screen, over three at full strength', () => {
    const { endCard } = trailer;
    const card = partOf(cut, 'end-card');
    assert.ok(endCard.titleFrom >= endCard.stillFrom);
    assert.equal(cut.titleFrom, card.start + endCard.titleFrom - 1);
    assert.equal(cut.titleFrom % (spacing / 2), 0);
    const onScreen = (cut.frames - cut.titleFrom) / FPS;
    assert.ok(onScreen >= 4 && onScreen <= 5, `${onScreen} s on screen`);
    // Between its own fade-in and the film's closing fade, which is as long as a fade between shots.
    const atFullStrength = onScreen - TITLE_FADE_SECONDS - REEL_FADE;
    assert.ok(atFullStrength >= 3, `${atFullStrength} s at full strength`);
  });

  void it('runs as long as its parts: the shots, two bars of bosses and the end card with its hold', () => {
    const card = partOf(cut, 'end-card');
    assert.equal(cut.frames, card.start + card.frames);
    assert.equal(
      cut.frames,
      (trailer.shots.length + 1) * spacing +
        sceneFrames(trailer.endCard.scene) +
        trailer.endCard.holdFrames
    );
    assert.equal(cut.frames / FPS, 36);
  });

  void it('refuses frames a film does not have', () => {
    const [boss, ...others] = trailer.bosses;
    const beyond = { ...boss, to: sceneFrames(boss.scene) + 1 };
    assert.throws(
      () =>
        trailerCut(
          { ...trailer, bosses: [beyond, ...others] },
          sceneFrames,
          FADE_FRAMES
        ),
      /takes the frames/
    );
  });

  void it('refuses a title before the camera stands still, or after the card is gone', () => {
    const { endCard } = trailer;
    const after = sceneFrames(endCard.scene) + endCard.holdFrames + 1;
    for (const titleFrom of [endCard.stillFrom - 1, after]) {
      assert.throws(
        () =>
          trailerCut(
            { ...trailer, endCard: { ...endCard, titleFrom } },
            sceneFrames,
            FADE_FRAMES
          ),
        /title comes in/
      );
    }
  });
});
