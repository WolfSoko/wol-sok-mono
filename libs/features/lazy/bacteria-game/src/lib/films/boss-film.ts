import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { PlayKind } from '../flow/play-modes';
import { ProgressService } from '../progress.service';
import { GameSettingsService } from '../settings.service';
import {
  BOSS_FILM_KINDS,
  BOSS_FILM_LEVELS,
  type BossFilmId,
  bossFilmOf,
  isBossFilm,
} from './boss-films';
import { type FilmEnded, FilmScreen } from './film-screen';
import { FilmSession } from './film-session';

/** The match about to start, as far as a boss film asks. */
export interface BossMatchAhead {
  /** The mode it is played in. */
  readonly kind: PlayKind;
  /** The level it is played on. */
  readonly levelId: string;
}

/**
 * The films of the boss levels (`BOSS_FILMS`): each reveals its level's
 * boss before the player fights it.
 *
 * A boss film plays by itself before a match on its level against the
 * computer (`BOSS_FILM_KINDS`), until it was on this device's screen - the
 * rules of the tutorial film (`TutorialFilm`): the device setting
 * `bossFilmsSeen` keeps the films the player has had, watched to their end
 * or skipped by them, before a match or from "How to play". A film the
 * game closed itself - a match that started over it - was not had, and
 * comes again. A film that failed is not offered again before a match of
 * the same visit (`FilmSession`), so a missing connection delays one start
 * at most. With less motion asked for it does not start by itself.
 *
 * "How to play" lists a boss film once its level is open on the
 * campaign's ladder - the level the player has reached - or once the
 * device has shown it ({@link unlocked}). Provided by the stage component,
 * one per stage.
 */
@Injectable()
export class BossFilm {
  private readonly films = inject(FilmScreen);
  private readonly session = inject(FilmSession);
  private readonly settings = inject(GameSettingsService);
  private readonly progress = inject(ProgressService);

  public constructor() {
    this.films.endings
      .pipe(takeUntilDestroyed())
      .subscribe((ended) => this.note(ended));
  }

  /**
   * Shows the film of the level the match is about to start on, where it
   * is due, and resolves once the match may start - null where no film is
   * due, so that match starts at once. Called on the tap that starts the
   * match, so the browser lets the film have its sound.
   */
  public beforeMatch({ kind, levelId }: BossMatchAhead): Promise<void> | null {
    const film = bossFilmOf(levelId);
    if (film === null || !BOSS_FILM_KINDS.has(kind) || !this.due(film)) {
      return null;
    }
    return this.films.play(film).then(() => undefined);
  }

  /**
   * True while "How to play" offers `film`: its level is open on the
   * campaign's ladder, or the device has shown it already.
   */
  public unlocked(film: BossFilmId): boolean {
    return (
      !(BOSS_FILM_LEVELS[film] in this.progress.ladderLocks()) ||
      this.seen(film)
    );
  }

  /** Keeps what became of a boss film, whoever showed it. */
  private note({ id, ending }: FilmEnded): void {
    if (!isBossFilm(id)) {
      return;
    }
    if (ending === 'failed') {
      this.session.bossFilmsFailed.add(id);
    } else if (ending !== 'closed' && !this.seen(id)) {
      this.settings.set('bossFilmsSeen', [
        ...this.settings.value('bossFilmsSeen'),
        id,
      ]);
    }
  }

  /**
   * True while the stage can show `film` to a player who has not had it on
   * this device. What the storage has not told yet counts against the
   * film: nobody waits for it.
   */
  private due(film: BossFilmId): boolean {
    return (
      this.films.canStartUnasked() &&
      !this.session.bossFilmsFailed.has(film) &&
      this.settings.loaded() &&
      !this.seen(film)
    );
  }

  private seen(film: BossFilmId): boolean {
    return this.settings.value('bossFilmsSeen').includes(film);
  }
}
