import type { PlayKind } from '../flow/play-modes';
import type { FilmId } from './film-catalog';

/**
 * The film of each boss level, by the level's id: a reveal of its boss,
 * played before the level's first match (`BossFilm`).
 */
export const BOSS_FILMS = {
  meltdown: 'meltdown',
  'patient-zero': 'patientZero',
  leviathan: 'leviathan',
} as const satisfies Readonly<Record<string, FilmId>>;

/** The film of a boss level. */
export type BossFilmId = (typeof BOSS_FILMS)[keyof typeof BOSS_FILMS];

/** The films of the boss levels, in the campaign's order. */
export const BOSS_FILM_IDS: readonly BossFilmId[] = Object.values(BOSS_FILMS);

/** The boss level each boss film belongs to, by the film. */
export const BOSS_FILM_LEVELS = Object.fromEntries(
  Object.entries(BOSS_FILMS).map(([level, film]) => [film, level])
) as Readonly<Record<BossFilmId, string>>;

/** The film of the level `levelId`, null for a level without a boss film. */
export function bossFilmOf(levelId: string): BossFilmId | null {
  return Object.hasOwn(BOSS_FILMS, levelId)
    ? BOSS_FILMS[levelId as keyof typeof BOSS_FILMS]
    : null;
}

/** True for the id of a boss film. */
export function isBossFilm(value: unknown): value is BossFilmId {
  return (BOSS_FILM_IDS as readonly unknown[]).includes(value);
}

/**
 * The modes whose start may show a boss film first: a match against the
 * computer, on the campaign's ladder or in free play. The daily level, an
 * endless run, a match for two, an online match and a ghost's start
 * without it - and the training has no boss level.
 */
export const BOSS_FILM_KINDS: ReadonlySet<PlayKind> = new Set([
  'campaign',
  'free',
]);
