import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { reducedMotionNow } from '@wolsok/feat-bacteria-rendering';
import { ProgressService } from '../progress.service';
import { GameSettingsService } from '../settings.service';
import { FilmScreen } from './film-screen';
import { FilmSession } from './film-session';

/**
 * The film "move and eat" before a new player's first match against the
 * computer or on a training mission.
 *
 * It is offered once: the device setting `tutorialFilmSeen` keeps that it
 * was on the screen, watched or skipped, before a match or from "How to
 * play". Only a new player gets it - one who has earned no XP, so never
 * finished a match or a mission: whoever has played knows how to move and
 * eat, and is not held up for a film they never saw. A film that failed is
 * not offered again before a match of the same visit (`FilmSession`),
 * so a missing connection delays one start at most. With less motion asked
 * for it does not start by itself. Provided by the stage component, one
 * per stage.
 */
@Injectable()
export class TutorialFilm {
  private readonly films = inject(FilmScreen);
  private readonly session = inject(FilmSession);
  private readonly settings = inject(GameSettingsService);
  private readonly progress = inject(ProgressService);

  public constructor() {
    this.films.endings.pipe(takeUntilDestroyed()).subscribe((ended) => {
      if (
        ended.id === 'tutorial' &&
        ended.ending !== 'failed' &&
        !this.settings.value('tutorialFilmSeen')
      ) {
        this.settings.set('tutorialFilmSeen', true);
      }
    });
  }

  /**
   * Shows the film before the match that is about to start, where it is
   * due, and resolves once the match may start - null where no film is
   * due, so that match starts at once. Called on the tap that starts the
   * match, so the browser lets the film have its sound.
   */
  public beforeMatch(): Promise<void> | null {
    if (!this.due()) {
      return null;
    }
    this.session.tutorialOffered = true;
    return this.films.play('tutorial').then(() => undefined);
  }

  /**
   * True for a new player this device has not shown the film, while the
   * stage can show one. What the storage has not told yet counts against
   * the film: nobody waits for it.
   */
  private due(): boolean {
    return (
      this.films.canShow() &&
      !this.session.tutorialOffered &&
      this.settings.loaded() &&
      !this.settings.value('tutorialFilmSeen') &&
      this.progress.loaded() &&
      this.progress.xp() === 0 &&
      !reducedMotionNow()
    );
  }
}
