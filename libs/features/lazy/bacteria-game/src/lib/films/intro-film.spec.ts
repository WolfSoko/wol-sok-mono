import {
  createEnvironmentInjector,
  EnvironmentInjector,
  type Provider,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { settle } from '../../testing/fullscreen-stubs';
import { GAME_SUPPORT_OPTIONS } from '../../testing/game-support-options';
import { LateGameStorage } from '../../testing/late-game-storage';
import { stubReducedMotion } from '../../testing/media-stubs';
import { ProfileGate } from '../menu/profile-gate';
import { GameSettingsService } from '../settings.service';
import { SPLASH_ID } from '../splash';
import { DeviceStorage } from '../storage/game-storage';
import { GAME_SUPPORT } from '../support/game-support';
import { FilmScreen, type FilmShowing } from './film-screen';
import { INTRO_START_TIMEOUT_MS, IntroFilm } from './intro-film';

describe('IntroFilm', () => {
  const ready = signal(false);
  let splash: HTMLElement;
  let screen: FilmScreen;

  const ON_SITE: Provider = {
    provide: GAME_SUPPORT,
    useValue: GAME_SUPPORT_OPTIONS,
  };

  /** A stage with a film player on it, on the game's own site unless told. */
  function stage(providers: Provider[] = [ON_SITE]): void {
    TestBed.configureTestingModule({
      providers: [
        FilmScreen,
        IntroFilm,
        { provide: ProfileGate, useValue: { ready } },
        ...providers,
      ],
    });
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    TestBed.inject(IntroFilm);
  }

  /** The player profile is known: the menu may show. */
  async function openGate(): Promise<void> {
    ready.set(true);
    TestBed.tick();
    await settle();
  }

  /** The film on the screen. */
  function film(): FilmShowing {
    const showing = screen.showing();
    if (showing === null) {
      throw new Error('no film on the screen');
    }
    return showing;
  }

  function splashGone(): boolean {
    return splash.classList.contains('done');
  }

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    ready.set(false);
    splash = document.createElement('div');
    splash.id = SPLASH_ID;
    document.body.append(splash);
  });

  afterEach(() => {
    jest.useRealTimers();
    splash.remove();
  });

  it('waits with the loading screen for the player profile', async () => {
    stage();
    TestBed.tick();
    await settle();

    expect(screen.showing()).toBeNull();
    expect(splashGone()).toBe(false);
  });

  it('plays once the profile is known, the loading screen going once the stage rendered the film over the menu', async () => {
    stage();

    await openGate();

    expect(screen.showing()?.id).toBe('intro');
    // Not rendered yet: the fade would show the menu.
    expect(splashGone()).toBe(false);

    TestBed.tick();

    expect(splashGone()).toBe(true);
    expect(screen.showing()?.id).toBe('intro');
  });

  it('gives the film a short time to start, then the menu shows', async () => {
    stage();
    await openGate();
    TestBed.tick();

    jest.advanceTimersByTime(INTRO_START_TIMEOUT_MS - 1);
    expect(screen.showing()).not.toBeNull();
    jest.advanceTimersByTime(1);

    expect(screen.showing()).toBeNull();
  });

  it('lets the loading screen go when the film is over before the stage rendered it', async () => {
    stage();
    await openGate();

    screen.finish(film(), 'failed');
    await settle();

    expect(splashGone()).toBe(true);
  });

  it('shows the menu at once without a film: inside the showcase', async () => {
    stage([]);

    await openGate();

    expect(screen.showing()).toBeNull();
    expect(splashGone()).toBe(true);
  });

  it('shows the menu at once with the intro switched off', async () => {
    stage();
    TestBed.inject(GameSettingsService).set('introFilm', false);

    await openGate();

    expect(screen.showing()).toBeNull();
    expect(splashGone()).toBe(true);
  });

  it('plays nothing while the stored settings are unknown: the player may have switched it off', async () => {
    stage([
      ON_SITE,
      { provide: DeviceStorage, useValue: new LateGameStorage() },
    ]);

    await openGate();

    expect(screen.showing()).toBeNull();
    expect(splashGone()).toBe(true);
  });

  it('plays nothing where the system asks for less motion', async () => {
    const restore = stubReducedMotion(true);
    stage();

    await openGate();

    expect(screen.showing()).toBeNull();
    expect(splashGone()).toBe(true);
    restore();
  });

  it('plays where the system does not ask for less motion', async () => {
    const restore = stubReducedMotion(false);
    stage();

    await openGate();

    expect(screen.showing()?.id).toBe('intro');
    restore();
  });

  it('does not play again when another player’s profile has loaded', async () => {
    stage();
    await openGate();
    screen.close();
    await settle();

    ready.set(false);
    TestBed.tick();
    await openGate();

    expect(screen.showing()).toBeNull();
  });

  it('plays once per visit of the page, also for a stage built anew', async () => {
    stage();
    await openGate();
    screen.close();
    await settle();

    const next = createEnvironmentInjector(
      [FilmScreen, IntroFilm],
      TestBed.inject(EnvironmentInjector)
    );
    const nextScreen = next.get(FilmScreen);
    nextScreen.attach();
    next.get(IntroFilm);
    TestBed.tick();
    await settle();

    expect(nextScreen.showing()).toBeNull();
    next.destroy();
  });

  it('gives a visit that began with the intro switched off no intro later', async () => {
    stage();
    const settings = TestBed.inject(GameSettingsService);
    settings.set('introFilm', false);
    await openGate();

    settings.set('introFilm', true);
    ready.set(false);
    TestBed.tick();
    await openGate();

    expect(screen.showing()).toBeNull();
  });

  describe('in a tab opened in the background', () => {
    function hide(hidden: boolean): void {
      Object.defineProperty(document, 'hidden', {
        value: hidden,
        configurable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }

    afterEach(() => hide(false));

    it('waits under the loading screen until the player looks', async () => {
      hide(true);
      stage();
      await openGate();

      expect(screen.showing()).toBeNull();
      expect(splashGone()).toBe(false);

      hide(false);
      await settle();

      expect(screen.showing()?.id).toBe('intro');
    });
  });
});
