import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { reducedMotionNow } from '@wolsok/feat-bacteria-rendering';
import type { MissionId } from '@wolsok/feat-shared-bacteria-engine';
import { ProgressService } from '../progress.service';
import { GameSettingsService } from '../settings.service';
import { type FilmEnded, FilmScreen } from './film-screen';
import { FilmSession } from './film-session';
import { isTutorialMission } from './tutorial-missions';

/**
 * The film "move and eat", the film of the training's first two missions
 * (`TUTORIAL_MISSIONS`).
 *
 * It plays by itself once per device, before the first match that calls
 * for it: either of its missions, whatever the player has played before -
 * the mission is the lesson the film shows - or a new player's first match
 * against the computer or on any training mission. New is who has earned
 * no XP, so never finished a match or a mission: whoever has played knows
 * how to move and eat, and is not held up for a film on the way to a
 * level.
 *
 * The device setting `tutorialFilmSeen` keeps that the player has had it:
 * watched to its end or skipped by them, before a match, from the mission
 * list or from "How to play". A film the game closed itself - a match that
 * started over it - was not had, and comes again. A film that failed is
 * not offered again before a match of the same visit (`FilmSession`), so a
 * missing connection delays one start at most. With less motion asked for
 * it does not start by itself. Provided by the stage component, one per
 * stage.
 */
@Injectable()
export class TutorialFilm {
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
   * Shows the film before the match that is about to start, where it is
   * due, and resolves once the match may start - null where no film is
   * due, so that match starts at once. `mission` is the training mission
   * the match is played for, null for any other match. Called on the tap
   * that starts the match, so the browser lets the film have its sound.
   */
  public beforeMatch(mission: MissionId | null): Promise<void> | null {
    if (!this.due(mission)) {
      return null;
    }
    return this.films.play('tutorial').then(() => undefined);
  }

  /** Keeps what became of the film, whoever showed it. */
  private note({ id, ending }: FilmEnded): void {
    if (id !== 'tutorial') {
      return;
    }
    if (ending === 'failed') {
      this.session.tutorialFailed = true;
    } else if (
      ending !== 'closed' &&
      !this.settings.value('tutorialFilmSeen')
    ) {
      this.settings.set('tutorialFilmSeen', true);
    }
  }

  /**
   * True while the stage can show the film to a player who has not had it
   * on this device, before one of its missions or a new player's match.
   * What the storage has not told yet counts against the film: nobody
   * waits for it.
   */
  private due(mission: MissionId | null): boolean {
    return (
      this.films.canShow() &&
      !this.session.tutorialFailed &&
      this.settings.loaded() &&
      !this.settings.value('tutorialFilmSeen') &&
      !reducedMotionNow() &&
      (isTutorialMission(mission) || this.newPlayer())
    );
  }

  private newPlayer(): boolean {
    return this.progress.loaded() && this.progress.xp() === 0;
  }
}
