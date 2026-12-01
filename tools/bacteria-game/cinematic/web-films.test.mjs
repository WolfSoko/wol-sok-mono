/**
 * The films as they leave the cinematic: the ones the game plays
 * (apps/bacteria-game-remote/src/videos, exported by web-films.ts) and the
 * trailer for YouTube (exported by youtube-trailer.ts). They are committed as
 * plain files, since CI and the deploys check out without Git LFS, and this
 * keeps the game from shipping a broken one: every film on the list is
 * there with its poster, is the file itself and not a pointer, plays in
 * every browser while it loads, and stays light. Run by `npx nx test tools`
 * from the workspace root.
 */
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  assertFileKind,
  fileKind,
  mp4BoxContent,
  mp4Boxes,
} from './film-files.ts';
import {
  filmIn,
  gameFilmsDir,
  posterOf,
  sceneName,
  sceneScript,
  shots,
  youtubeTrailer,
} from './scenes.ts';

/**
 * No film of the game is heavier: a phone loads it over the mobile network
 * while the player waits. The longest, the first cinematic, has 2.8 MB.
 */
const MAX_FILM_BYTES = 3_000_000;
/** A poster is there at once, before its film: a fraction of it. */
const MAX_POSTER_BYTES = 100_000;
/**
 * A video for YouTube is a plain git blob: no heavier than its length needs.
 * The trailer's 36 seconds at the bit rate of the folder's other videos
 * (youtube-trailer.ts) come to 13.5 MB.
 */
const MAX_YOUTUBE_BYTES = 14_000_000;
/** How an MP4's index names the picture and sound every browser plays: H.264 and AAC. */
const H264 = 'avc1';
const AAC = 'mp4a';

const GAME_FILMS = shots().game.map((scene) =>
  filmIn(gameFilmsDir, sceneName(scene))
);
const EXPORT_GAME_FILMS =
  'export it with `npx nx run bacteria-wars-cinematic:web-films`';

/** The names of a film's top-level boxes, in the file's order. */
function boxNames(film) {
  return mp4Boxes(film).map((box) => box.name);
}

/** Fails unless a film is H.264 with AAC, its index ahead of its content. */
function assertPlaysWhileLoading(film) {
  const boxes = mp4Boxes(film);
  const order = boxNames(film).join(' ');
  const index = boxes.findIndex((box) => box.name === 'moov');
  const content = boxes.findIndex((box) => box.name === 'mdat');
  assert.ok(index >= 0 && content >= 0, `${film} is no whole film: ${order}`);
  assert.ok(
    index < content,
    `${film} has its index behind its content (${order}): a browser loads all of it before it plays`
  );
  const streams = mp4BoxContent(film, boxes[index]).toString('latin1');
  assert.ok(streams.includes(H264), `${film} has no H.264 picture`);
  assert.ok(streams.includes(AAC), `${film} has no AAC sound`);
}

void describe('telling a film from what stands in its place', () => {
  const dir = mkdtempSync(join(tmpdir(), 'film-files-'));
  after(() => rmSync(dir, { recursive: true }));

  void it('a Git LFS pointer, an empty file and a missing one are no film', () => {
    const pointer = join(dir, 'pointer.mp4');
    writeFileSync(
      pointer,
      'version https://git-lfs.github.com/spec/v1\noid sha256:4d7a\nsize 6159035\n'
    );
    const empty = join(dir, 'empty.mp4');
    writeFileSync(empty, '');
    assert.equal(fileKind(pointer), 'lfs-pointer');
    assert.equal(fileKind(empty), 'empty');
    assert.equal(fileKind(join(dir, 'missing.mp4')), 'missing');
    assert.throws(() => assertFileKind(pointer, 'mp4'), /git lfs pull/);
    assert.throws(() => assertFileKind(empty, 'mp4'), /is empty/);
  });

  void it('a film and a picture are known by their first bytes, whatever their name', () => {
    const [film] = GAME_FILMS;
    assert.equal(fileKind(film), 'mp4');
    assert.equal(fileKind(posterOf(film)), 'jpeg');
    assert.throws(() => assertFileKind(posterOf(film), 'mp4'), /JPEG picture/);
    const text = join(dir, 'text.mp4');
    writeFileSync(text, 'no film at all, though named like one');
    assert.equal(fileKind(text), 'unknown');
  });

  void it('the boxes of a film are read in the order of the file', () => {
    const names = boxNames(GAME_FILMS[0]);
    assert.equal(names[0], 'ftyp');
    assert.ok(
      names.includes('moov') && names.includes('mdat'),
      names.join(' ')
    );
  });
});

void describe('the films of the game', () => {
  void it('are scenes of the cinematic, each named once', () => {
    const { game } = shots();
    assert.ok(game.length > 0);
    assert.equal(new Set(game).size, game.length);
    for (const scene of game) {
      assert.doesNotThrow(() => sceneScript(scene), scene);
    }
  });

  void it('are there, each with its poster: the files themselves, not pointers', () => {
    for (const film of GAME_FILMS) {
      assert.equal(fileKind(film), 'mp4', `${film}: ${EXPORT_GAME_FILMS}`);
      assert.equal(
        fileKind(posterOf(film)),
        'jpeg',
        `${posterOf(film)}: ${EXPORT_GAME_FILMS}`
      );
    }
  });

  void it('are all the game ships: no film stays behind once off the list', () => {
    const wanted = GAME_FILMS.flatMap((film) => [film, posterOf(film)]).map(
      (file) => basename(file)
    );
    assert.deepEqual(readdirSync(gameFilmsDir).sort(), wanted.sort());
  });

  void it('stay light enough for a phone', () => {
    for (const film of GAME_FILMS) {
      const [filmBytes, posterBytes] = [film, posterOf(film)].map(
        (file) => statSync(file).size
      );
      assert.ok(filmBytes <= MAX_FILM_BYTES, `${film}: ${filmBytes} bytes`);
      assert.ok(
        posterBytes <= MAX_POSTER_BYTES,
        `${posterOf(film)}: ${posterBytes} bytes`
      );
    }
  });

  void it('play in every browser, and before all of a film has loaded', () => {
    for (const film of GAME_FILMS) {
      assertPlaysWhileLoading(film);
    }
  });
});

void describe('the trailer for YouTube', () => {
  const videos = JSON.parse(
    readFileSync(join(dirname(youtubeTrailer), 'videos.json'), 'utf8')
  );

  void it('is the film itself, as a file git can hold', () => {
    assert.equal(
      fileKind(youtubeTrailer),
      'mp4',
      `${youtubeTrailer}: export it with \`npx nx run bacteria-wars-cinematic:youtube-trailer\``
    );
    assert.ok(statSync(youtubeTrailer).size <= MAX_YOUTUBE_BYTES);
    assertPlaysWhileLoading(youtubeTrailer);
  });

  void it('is on the list of the Android deploy once, unlisted, and no Play listing shows it', () => {
    const entries = videos.filter(
      (video) => video.file === basename(youtubeTrailer)
    );
    assert.equal(entries.length, 1);
    const [trailer] = entries;
    assert.equal(trailer.meta.privacy, 'unlisted');
    // With a listing the deploy would put it in place of that listing's promo video.
    assert.equal(trailer.listing, undefined);
  });

  void it('stands beside videos that are all files themselves: the deploy uploads what it finds', () => {
    for (const { file } of videos) {
      const video = join(dirname(youtubeTrailer), file);
      assert.equal(fileKind(video), 'mp4', video);
    }
  });
});
