import { DOCUMENT } from '@angular/common';
import { afterNextRender, inject, Injectable, Injector } from '@angular/core';
import { GameSettingsService } from '../settings.service';
import {
  dismissSplash,
  endLogoPage,
  hideSplash,
  showLogoPage,
} from '../splash';
import { onGameSite } from '../support/game-support';
import { FilmScreen } from './film-screen';
import { FilmSession } from './film-session';

/**
 * How long the intro may take to start, in ms: less than a film the player
 * asked for gets, since the menu waits finished behind the loading screen
 * meanwhile. On a line too slow for that the logo page follows at once.
 */
export const INTRO_START_TIMEOUT_MS = 3_000;

/**
 * The logo film that opens the game, between the site's loading screen
 * and the main menu: on the game's own site (inside the showcase nobody
 * "starts the app"), once per visit of the page, while the device setting
 * `introFilm` is on and the system does not ask for less motion. After it
 * the loading screen comes back as the logo page, which hands over to the
 * menu.
 *
 * The stage asks for it once the menu may show ({@link opening}), which
 * takes the loading screen away. Provided by the stage component, one per
 * stage. The intro played from "How to play" is not this: it goes straight
 * to `FilmScreen` and ends where the player was.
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
   * The opening under way: the film, or the logo page after it, still
   * holds the loading screen.
   */
  private underWay: Promise<void> | null = null;

  /**
   * The game opens: takes the site's loading screen away, and plays the
   * film where it is due. Resolves once the menu shows; asked again before
   * that, it answers with the same opening.
   *
   * - Without a film the loading screen goes at once.
   * - With one it fades out once the film's player is rendered over the
   *   menu, over the film's poster - its first frame - and its first
   *   moments, so the menu never flashes up between the two; it stays in
   *   the page. Once the film is over - watched, skipped or failed - it
   *   comes back as the logo page ({@link showLogoPage}), which then
   *   gives way to the menu. A film the game took away itself (`closed`:
   *   a match took the screen, the stage went) goes straight on.
   *
   * It does not wait for word that the picture runs: that word needs the
   * page's thread, busy as the game starts, while the picture plays on
   * without it - behind the loading screen it would be heard and not
   * seen. A film that fails to start leaves its poster up for
   * {@link INTRO_START_TIMEOUT_MS} at most; one that is over before the
   * stage rendered it turns the loading screen into the logo page at once.
   */
  public opening(): Promise<void> {
    // The game opens again while the intro or its logo page still shows -
    // the cloud's player came after the menu had shown - and must not take
    // the loading screen from them.
    this.underWay ??= this.open().finally(() => (this.underWay = null));
    return this.underWay;
  }

  /**
   * The game takes the screen - a match that started by itself, the Escape
   * the browser took to leave its fullscreen: the logo page after the
   * intro goes at once, and the opening is over. Tells whether one showed.
   */
  public giveWay(): boolean {
    return endLogoPage();
  }

  private async open(): Promise<void> {
    const due = this.due();
    this.session.introOffered = true;
    if (!due) {
      dismissSplash(this.document);
      return;
    }
    // A tab opened in the background plays nothing: the film waits there,
    // under the loading screen, for the player to look.
    await visible(this.document);
    const ending = this.films.play('intro', {
      startWithinMs: INTRO_START_TIMEOUT_MS,
    });
    await Promise.race([ending, rendered(this.injector)]);
    hideSplash(this.document);
    if ((await ending) === 'closed') {
      dismissSplash(this.document);
      return;
    }
    await showLogoPage(this.document);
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
