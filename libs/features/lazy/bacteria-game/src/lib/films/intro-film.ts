import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  effect,
  inject,
  Injectable,
  Injector,
  untracked,
} from '@angular/core';
import { reducedMotionNow } from '@wolsok/feat-bacteria-rendering';
import { ProfileGate } from '../menu/profile-gate';
import { GameSettingsService } from '../settings.service';
import { dismissSplash } from '../splash';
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
 * It takes its turn once the player profile is known (`ProfileGate`), as
 * the menu does. The loading screen stays until the film's player is
 * rendered over the menu and then fades out over the film's poster - its
 * first frame - and its first moments, so the menu never flashes up
 * between the two. It does not wait for word that the picture runs: that
 * word needs the page's thread, busy as the game starts, while the
 * picture plays on without it - behind the loading screen it would be
 * heard and not seen. A film that fails to start leaves its poster up for
 * {@link INTRO_START_TIMEOUT_MS} at most, then the menu shows. Without a
 * film the loading screen goes as before (#3241). Provided by the stage
 * component, one per stage.
 */
@Injectable()
export class IntroFilm {
  private readonly films = inject(FilmScreen);
  private readonly session = inject(FilmSession);
  private readonly settings = inject(GameSettingsService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly onSite = onGameSite();

  public constructor() {
    const gate = inject(ProfileGate);
    effect(() => {
      if (gate.ready()) {
        untracked(() => this.open());
      }
    });
  }

  /** The menu may show: the film first where it is due, else the menu. */
  private open(): void {
    const due = this.due();
    this.session.introOffered = true;
    if (due) {
      void this.play();
    } else {
      dismissSplash(this.document);
    }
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
      !reducedMotionNow()
    );
  }

  private async play(): Promise<void> {
    // A tab opened in the background plays nothing: the film waits there,
    // under the loading screen, for the player to look.
    await visible(this.document);
    const film = this.films.play('intro', {
      startWithinMs: INTRO_START_TIMEOUT_MS,
    });
    // Not before the player covers the menu: the fade would show it.
    afterNextRender(() => dismissSplash(this.document), {
      injector: this.injector,
    });
    await film;
    // Whatever became of that render, the menu must not stay covered.
    dismissSplash(this.document);
  }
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
