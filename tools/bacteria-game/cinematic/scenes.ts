/**
 * The scenes of apps/bacteria-wars-cinematic: where their scripts, their
 * built .blend files and their films are, and how Blender builds one.
 *
 * A scene is named by its script in blender/scenes/ without the extension
 * (`dish_duel`); its work folder and its film take the name with dashes
 * (`dish-duel`). BLENDER is the Blender executable (default `blender` on the
 * PATH).
 *
 * Also where the films go from there: into the game (web-films.ts) and, the
 * trailer, to YouTube (youtube-trailer.ts).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { TrailerShots } from './trailer-cut.ts';

export const projectDir = resolve('apps/bacteria-wars-cinematic');
export const rendersDir = join(projectDir, 'renders');
/** The reel cut from the feature shots (reel.ts), as its film is named. */
export const REEL = 'bacteria-wars-reel';
/**
 * The films the game plays, with a poster each: the game's site serves this
 * folder as `/videos/` (apps/bacteria-game-remote/project.json).
 */
export const gameFilmsDir = resolve('apps/bacteria-game-remote/src/videos');
/** The trailer cut from the feature shots and the boss reveals (trailer.ts), as its film is named. */
export const TRAILER = 'bacteria-wars-trailer';
/**
 * The trailer among the videos the Android deploy puts on YouTube
 * (videos.json beside it). It carries no language in its name as the promos
 * there do: its only text is the game's name, so one file is the video in
 * every language.
 */
export const youtubeTrailer = resolve(
  'apps/bacteria-wars-android/store/promo-video/bacteria-wars-trailer-landscape.mp4'
);
const workRoot = resolve('dist/bacteria-wars-cinematic');

/** The scene built when none is named: the first cinematic. */
export const DEFAULT_SCENE = 'bacteria_fight';

/**
 * What every run of Blender starts with: in the background, and failing when
 * a Python script raises (without the exit code Blender ends as if all went
 * well, and a scene that failed to build would leave its old .blend in use).
 */
export const BLENDER_BATCH = ['-b', '--python-exit-code', '1'];

/** Runs Blender in the background and returns what it printed. */
export function blender(args: string[]): string {
  return execFileSync(
    process.env['BLENDER'] ?? 'blender',
    [...BLENDER_BATCH, ...args],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }
  );
}

/** The script of a scene given by name (`dish_duel`) or as a path to a .py file. */
export function sceneScript(scene: string): string {
  const script = scene.endsWith('.py')
    ? resolve(scene)
    : join(projectDir, 'blender/scenes', `${scene}.py`);
  if (!existsSync(script)) {
    throw new Error(`no scene script ${script}`);
  }
  return script;
}

/**
 * How many frames a scene's film has, as its script says: every scene
 * starts at frame 1 (`stage.reset()`) and names its last as `END`.
 */
export function sceneFrames(scene: string): number {
  const script = sceneScript(scene);
  const end = /^END = (\d+)$/m.exec(readFileSync(script, 'utf8'));
  if (!end) {
    throw new Error(`${script} names no END: how long is its film?`);
  }
  return Number(end[1]);
}

/** `blender/scenes/dish_duel.py` or `some/dish_duel.blend` -> `dish-duel`. */
export function sceneName(source: string): string {
  return basename(source)
    .replace(/\.(blend|py)$/, '')
    .replaceAll('_', '-');
}

/** The film of that name (`dish-duel`) in a folder. */
export function filmIn(dir: string, name: string): string {
  return join(dir, `${name}.mp4`);
}

/** The poster beside a film: the same name, as a JPEG. */
export function posterOf(film: string): string {
  return film.replace(/.mp4$/, '.jpg');
}

/** Where a scene's .blend, frames and previews are kept, outside git. */
export function workDir(name: string): string {
  return join(workRoot, name);
}

export function sceneBlend(name: string): string {
  return join(workDir(name), `${name}.blend`);
}

/**
 * Builds a scene's .blend from its script, unless it is newer than every
 * Python file of the project (`force` builds it anyway). Returns the .blend.
 */
export function buildScene(scene: string, force = false): string {
  const script = sceneScript(scene);
  const blend = sceneBlend(sceneName(script));
  if (
    !force &&
    existsSync(blend) &&
    statSync(blend).mtimeMs > newestSource(script)
  ) {
    console.log(`${blend} is up to date`);
    return blend;
  }
  console.log(`Building ${blend} from ${script}`);
  blender(['--factory-startup', '--python', script, '--', blend]);
  return blend;
}

/**
 * The modification time of the newest Python file a scene is built from: its
 * script (which may lie outside the project) and the project's files below
 * blender/. A file git lists but that is gone counts as changed just now.
 */
function newestSource(script: string): number {
  const files = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '--', '*.py'],
    { cwd: join(projectDir, 'blender'), encoding: 'utf8' }
  )
    .split('\n')
    .filter(Boolean);
  const sources = [
    script,
    ...files.map((file) => join(projectDir, 'blender', file)),
  ];
  return Math.max(
    ...sources.map((file) =>
      existsSync(file) ? statSync(file).mtimeMs : Infinity
    )
  );
}

interface Shots {
  /** The scenes of the feature reel, in the order they are cut. */
  reel: string[];
  /** The scenes whose films play inside the game (web-films.ts). */
  game: string[];
  /** The trailer: feature shots, snippets of the boss reveals and the end card (trailer.ts). */
  trailer: TrailerShots;
}

/** The shots listed in apps/bacteria-wars-cinematic/shots.json. */
export function shots(): Shots {
  return JSON.parse(
    readFileSync(join(projectDir, 'shots.json'), 'utf8')
  ) as Shots;
}
