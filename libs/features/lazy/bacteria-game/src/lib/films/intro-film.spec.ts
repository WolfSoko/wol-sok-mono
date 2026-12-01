import {
  createEnvironmentInjector,
  EnvironmentInjector,
  type Provider,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { settle } from '../../testing/fullscreen-stubs';
import { GAME_SUPPORT_OPTIONS } from '../../testing/game-support-options';
import { LateGameStorage } from '../../testing/late-game-storage';
import { setPageHidden, stubReducedMotion } from '../../testing/media-stubs';
import { GameSettingsService } from '../settings.service';
import {
  LOGO_PAGE_CLASS,
  LOGO_PAGE_HOLD_MS,
  SPLASH_FADE_MS,
  SPLASH_HIDDEN_CLASS,
  SPLASH_ID,
} from '../splash';
import { DeviceStorage } from '../storage/game-storage';
import { GAME_SUPPORT } from '../support/game-support';
import { type FilmEnding, FilmScreen, type FilmShowing } from './film-screen';
import { INTRO_START_TIMEOUT_MS, IntroFilm } from './intro-film';

describe('IntroFilm', () => {
  let screen: FilmScreen;
  let intro: IntroFilm;
  let splash: HTMLElement;

  const ON_SITE: Provider = {
    provide: GAME_SUPPORT,
    useValue: GAME_SUPPORT_OPTIONS,
  };

  /** A stage with a film player on it, on the game's own site unless told. */
  function stage(providers: Provider[] = [ON_SITE]): void {
    TestBed.configureTestingModule({
      providers: [FilmScreen, IntroFilm, ...providers],
    });
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    intro = TestBed.inject(IntroFilm);
  }

  /**
   * The game opens: the menu may show. Tells whether the opening is over:
   * the menu shows.
   */
  async function open(film: IntroFilm = intro): Promise<() => boolean> {
    let over = false;
    void film.opening().then(() => {
      over = true;
    });
    await settle();
    return () => over;
  }

  /** The film on the screen. */
  function film(): FilmShowing {
    const showing = screen.showing();
    if (showing === null) {
      throw new Error('no film on the screen');
    }
    return showing;
  }

  /** Whether the loading screen is up, as the loading screen or the logo page. */
  function splashShown(): boolean {
    return (
      document.getElementById(SPLASH_ID) !== null &&
      !splash.classList.contains(SPLASH_HIDDEN_CLASS)
    );
  }

  function logoPageShown(): boolean {
    return splashShown() && splash.classList.contains(LOGO_PAGE_CLASS);
  }

  /** The film is rendered over the menu, then ends as told. */
  async function filmEnds(ending: FilmEnding): Promise<void> {
    TestBed.tick();
    await settle();
    screen.finish(film(), ending);
    await settle();
  }

  /** The opening is over at once, the loading screen gone without a logo page. */
  function expectStraightToMenu(over: () => boolean): void {
    expect(over()).toBe(true);
    expect(splashShown()).toBe(false);
    expect(splash.classList).not.toContain(LOGO_PAGE_CLASS);
  }

  /** The logo page has had its time. */
  async function logoPageHeld(): Promise<void> {
    jest.advanceTimersByTime(SPLASH_FADE_MS + LOGO_PAGE_HOLD_MS);
    await settle();
  }

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    splash = document.createElement('div');
    splash.id = SPLASH_ID;
    document.body.append(splash);
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    splash.remove();
    jest.useRealTimers();
  });

  it('plays nothing before the game opens', async () => {
    stage();
    TestBed.tick();
    await settle();

    expect(screen.showing()).toBeNull();
  });

  it('plays as the game opens, the loading screen staying until the stage rendered the film over the menu', async () => {
    stage();

    const over = await open();

    expect(screen.showing()?.id).toBe('intro');
    // Not rendered yet: the fade would show the menu.
    expect(splashShown()).toBe(true);

    TestBed.tick();
    await settle();

    // It fades out over the film, and waits there for the logo page.
    expect(splashShown()).toBe(false);
    expect(document.getElementById(SPLASH_ID)).toBe(splash);
    expect(screen.showing()?.id).toBe('intro');
    expect(over()).toBe(false);
  });

  it.each<FilmEnding>(['watched', 'skipped', 'failed'])(
    'hands over to the logo page once the film was %s, then to the menu',
    async (ending) => {
      stage();
      const over = await open();

      await filmEnds(ending);

      expect(logoPageShown()).toBe(true);
      expect(over()).toBe(false);

      await logoPageHeld();

      expect(splashShown()).toBe(false);
      expect(over()).toBe(true);
      jest.advanceTimersByTime(SPLASH_FADE_MS);
      expect(document.getElementById(SPLASH_ID)).toBeNull();
    }
  );

  it('goes straight on once the game took the film away: a match took the screen', async () => {
    stage();
    const over = await open();

    await filmEnds('closed');

    expect(splashShown()).toBe(false);
    expect(splash.classList).not.toContain(LOGO_PAGE_CLASS);
    expect(over()).toBe(true);
  });

  it('gives the film a short time to start, then the menu shows', async () => {
    stage();
    await open();
    TestBed.tick();

    jest.advanceTimersByTime(INTRO_START_TIMEOUT_MS - 1);
    expect(screen.showing()).not.toBeNull();
    jest.advanceTimersByTime(1);

    expect(screen.showing()).toBeNull();
  });

  it('leaves the handover to the opening under way when the game opens again: the cloud’s player came after the menu showed', async () => {
    stage();
    const over = await open();
    TestBed.tick();
    await settle();

    const again = await open();

    expect(document.getElementById(SPLASH_ID)).toBe(splash);
    expect(screen.showing()?.id).toBe('intro');
    expect(again()).toBe(false);

    screen.finish(film(), 'watched');
    await settle();

    expect(logoPageShown()).toBe(true);
    await logoPageHeld();
    expect(over()).toBe(true);
    expect(again()).toBe(true);
  });

  it('goes straight on when the stage goes during the film', async () => {
    stage();
    const over = await open();
    TestBed.tick();
    await settle();

    TestBed.resetTestingModule();
    await settle();

    expect(over()).toBe(true);
    expect(splashShown()).toBe(false);
    expect(splash.classList).not.toContain(LOGO_PAGE_CLASS);
  });

  it('turns the loading screen into the logo page when the film is over before the stage rendered it', async () => {
    stage();
    const over = await open();

    screen.finish(film(), 'failed');
    await settle();

    expect(logoPageShown()).toBe(true);
    await logoPageHeld();
    expect(over()).toBe(true);
  });

  it('lets the loading screen go at once without a film: inside the showcase', async () => {
    stage([]);

    const over = await open();

    expect(screen.showing()).toBeNull();
    expectStraightToMenu(over);
  });

  it('lets it go at once with the intro switched off', async () => {
    stage();
    TestBed.inject(GameSettingsService).set('introFilm', false);

    const over = await open();

    expect(screen.showing()).toBeNull();
    expectStraightToMenu(over);
  });

  it('plays nothing while the stored settings are unknown: the player may have switched it off', async () => {
    stage([
      ON_SITE,
      { provide: DeviceStorage, useValue: new LateGameStorage() },
    ]);

    const over = await open();

    expect(screen.showing()).toBeNull();
    expectStraightToMenu(over);
  });

  it('plays nothing where the system asks for less motion', async () => {
    const restore = stubReducedMotion(true);
    stage();

    const over = await open();

    expect(screen.showing()).toBeNull();
    expectStraightToMenu(over);
    restore();
  });

  it('plays where the system does not ask for less motion', async () => {
    const restore = stubReducedMotion(false);
    stage();

    await open();

    expect(screen.showing()?.id).toBe('intro');
    restore();
  });

  it('plays nothing on a stage without a film player, and holds the menu back for none', async () => {
    TestBed.configureTestingModule({
      providers: [FilmScreen, IntroFilm, ON_SITE],
    });
    screen = TestBed.inject(FilmScreen);

    const over = await open(TestBed.inject(IntroFilm));

    expect(screen.showing()).toBeNull();
    expectStraightToMenu(over);
  });

  it('does not play again when the game opens anew: another player’s profile has loaded', async () => {
    stage();
    await open();
    screen.close();
    await settle();

    const over = await open();

    expect(screen.showing()).toBeNull();
    expectStraightToMenu(over);
  });

  it('plays once per visit of the page, also for a stage built anew', async () => {
    stage();
    await open();
    screen.close();
    await settle();

    const next = createEnvironmentInjector(
      [FilmScreen, IntroFilm],
      TestBed.inject(EnvironmentInjector)
    );
    const nextScreen = next.get(FilmScreen);
    nextScreen.attach();
    const over = await open(next.get(IntroFilm));

    expect(nextScreen.showing()).toBeNull();
    expectStraightToMenu(over);
    next.destroy();
  });

  it('gives a visit that began with the intro switched off no intro later', async () => {
    stage();
    const settings = TestBed.inject(GameSettingsService);
    settings.set('introFilm', false);
    await open();

    settings.set('introFilm', true);
    await open();

    expect(screen.showing()).toBeNull();
  });

  describe('in a tab opened in the background', () => {
    afterEach(() => setPageHidden(false));

    it('waits under the loading screen until the player looks', async () => {
      setPageHidden(true);
      stage();
      const over = await open();

      expect(screen.showing()).toBeNull();
      expect(over()).toBe(false);

      setPageHidden(false);
      await settle();

      expect(screen.showing()?.id).toBe('intro');
    });
  });
});
