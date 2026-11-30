import { DOCUMENT } from '@angular/common';
import { afterNextRender, inject, Injectable, Injector } from '@angular/core';
import { GameSettingsService } from '../settings.service';
import { onGameSite } from '../support/game-support';
import { FilmScreen } from './film-screen';
import { FilmSession } from './film-session';

/**
 * How long the intro may take to start, in ms: less than a film the player
 * asked for gets, since the menu waits finished behind the loading screen
 * meanwhile. On a line too slow for that the game opens without it.
 */
export const INTRO_START_TIMEOUT_MS = 3_000;

/**
 * The logo film that opens the game, between the site's loading screen
 * and the main menu: on the game's own site (inside the showcase nobody
 * "starts the app"), once per visit of the page, while the device setting
 * `introFilm` is on and the system does not ask for less motion.
 *
 * The stage asks for it once the menu may show ({@link opening}) and
 * takes its loading screen away after it. Provided by the stage component,
 * one per stage.
 */
@Injectable()
export class IntroFilm {
  private readonly films = inject(FilmScreen);
  private readonly session = inject(FilmSession);
  private readonly settings = inject(GameSettingsService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly onSite = onGameSite();

  /**
   * The game opens: plays the film where it is due, and resolves once the
   * loading screen may go - at once without a film, else once the film's
   * player is rendered over the menu. The loading screen then fades out
   * over the film's poster - its first frame - and its first moments, so
   * the menu never flashes up between the two.
   *
   * It does not wait for word that the picture runs: that word needs the
   * page's thread, busy as the game starts, while the picture plays on
   * without it - behind the loading screen it would be heard and not
   * seen. A film that fails to start leaves its poster up for
   * {@link INTRO_START_TIMEOUT_MS} at most, then the menu shows; one that
   * is over before the stage rendered it lets the loading screen go too.
   */
  public async opening(): Promise<void> {
    const due = this.due();
    this.session.introOffered = true;
    if (!due) {
      return;
    }
    // A tab opened in the background plays nothing: the film waits there,
    // under the loading screen, for the player to look.
    await visible(this.document);
    const over = this.films.play('intro', {
      startWithinMs: INTRO_START_TIMEOUT_MS,
    });
    await Promise.race([over, rendered(this.injector)]);
  }

  /**
   * True on the game's first opening of this visit where the film plays.
   * Settings that have not answered count as the film switched off: the
   * player may have done so.
   */
  private due(): boolean {
    return (
      this.onSite &&
      !this.session.introOffered &&
      this.settings.loaded() &&
      this.settings.value('introFilm') &&
      this.films.canStartUnasked()
    );
  }
}

/** Resolves once the stage has rendered what it shows now. */
function rendered(injector: Injector): Promise<void> {
  return new Promise((resolve) => afterNextRender(resolve, { injector }));
}

/** Resolves once the page is on the screen - at once where it is already. */
function visible(doc: Document): Promise<void> {
  if (!doc.hidden) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const look = (): void => {
      if (!doc.hidden) {
        doc.removeEventListener('visibilitychange', look);
        resolve();
      }
    };
    doc.addEventListener('visibilitychange', look);
  });
}
