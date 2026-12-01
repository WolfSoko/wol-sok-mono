import { GAME_SITE_URL } from '@wolsok/feat-shared-bacteria-engine';
import type { TranslationKey } from '../i18n/game-texts';

/**
 * When the game's name shows over the intro, in ms of the film's clock:
 * from 3 s on its dish has settled in the left third and the right half is
 * dark (frames 97 to 120 hold still).
 */
export const INTRO_TITLE_FROM_MS = 3_000;

/** One rendered film of the game. */
export interface Film {
  /** Its file under {@link FILMS_PATH}, without the ending. */
  readonly file: string;
  /** True where its line of text ({@link filmAbout}) shows over the picture. */
  readonly captioned: boolean;
  /**
   * When the game's name shows on the right of the picture, in ms of the
   * film's own clock: once what the film shows leaves that side dark.
   * Null for a film without it.
   */
  readonly titleFromMs: number | null;
}

/**
 * The films the game plays, by what each is for. They are files of the
 * game's own site (720p H.264 with AAC sound, each with a poster that is
 * its first frame), fetched when they play: no build bundles them and the
 * service worker does not cache them, so a film may never start. Whoever
 * plays one goes on as if it had been skipped.
 */
export const FILMS = {
  /**
   * The logo film: the camera rises over a petri dish until it looks like
   * the app's icon. It opens the game on its own site, its name on the
   * right of the picture once the dish has settled.
   */
  intro: {
    file: 'title-dish',
    captioned: false,
    titleFromMs: INTRO_TITLE_FROM_MS,
  },
  /**
   * "Move and eat": a colony follows its crosshair from pellet to pellet
   * and grows. The film of the training's first two missions, and of a
   * new player's first match.
   */
  tutorial: { file: 'feeding', captioned: true, titleFromMs: null },
  /**
   * Rod bacteria burst a big coccus inside a blood vessel: the reward for
   * the first win on the level "Bloodstream".
   */
  victory: { file: 'bacteria-fight', captioned: false, titleFromMs: null },
  /**
   * Phages fall onto a colony, land, and the struck cells burst: the film
   * of the weapon "phage strike", played as the player buys it.
   */
  phage: { file: 'phage-strike', captioned: false, titleFromMs: null },
  /**
   * The boss of "16 · Meltdown" rises in the melting reactor and throws its
   * toxin bomb: the film before that level's first match (`BossFilm`).
   */
  meltdown: { file: 'meltdown', captioned: false, titleFromMs: null },
  /**
   * Patient zero waits in its ward, and its phage strike turns the bacteria
   * it hits into its own: the film before "17 · Patient Zero".
   */
  patientZero: { file: 'patient-zero', captioned: false, titleFromMs: null },
  /**
   * The leviathan stirs in the abyss and breathes its cryo pulse: the film
   * before "24 · Leviathan", the campaign's finale.
   */
  leviathan: { file: 'leviathan', captioned: false, titleFromMs: null },
} as const satisfies Record<string, Film>;

export type FilmId = keyof typeof FILMS;

export const FILM_IDS = Object.keys(FILMS) as FilmId[];

/** The folder of the game's site that serves the films. */
export const FILMS_PATH = 'videos';

/** Where a film and its poster are fetched from. */
export interface FilmSources {
  readonly video: string;
  readonly poster: string;
}

/**
 * The URLs of a film: from the site the game runs on where that is its own
 * (`onSite`), else from the game's site - inside the showcase only the
 * game's scripts are loaded, so a relative URL would miss the films there.
 */
export function filmSources(id: FilmId, onSite: boolean): FilmSources {
  const origin = onSite ? '' : GAME_SITE_URL;
  const file = `${origin}/${FILMS_PATH}/${FILMS[id].file}`;
  return { video: `${file}.mp4`, poster: `${file}.jpg` };
}

/** A film's name, as "How to play" lists it and screen readers hear it. */
export function filmTitle(id: FilmId): TranslationKey {
  return `films.${id}.title`;
}

/** A film in one line: what it shows. */
export function filmAbout(id: FilmId): TranslationKey {
  return `films.${id}.about`;
}
