import { type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { settle } from '../../testing/fullscreen-stubs';
import { LateGameStorage } from '../../testing/late-game-storage';
import { stubReducedMotion } from '../../testing/media-stubs';
import { PROGRESS_STORAGE_KEY } from '../progress.service';
import { GameSettingsService, SETTINGS_STORAGE_KEY } from '../settings.service';
import { DeviceStorage, GameStorage } from '../storage/game-storage';
import { type FilmEnding, FilmScreen, type FilmShowing } from './film-screen';
import { FilmSession } from './film-session';
import { TutorialFilm } from './tutorial-film';

describe('TutorialFilm', () => {
  let screen: FilmScreen;
  let tutorial: TutorialFilm;
  let settings: GameSettingsService;

  /** A stage with a film player on it, for a player new to the game. */
  function stage(providers: Provider[] = []): void {
    TestBed.configureTestingModule({
      providers: [FilmScreen, TutorialFilm, ...providers],
    });
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    tutorial = TestBed.inject(TutorialFilm);
    settings = TestBed.inject(GameSettingsService);
  }

  /** The film on the screen. */
  function film(): FilmShowing {
    const showing = screen.showing();
    if (showing === null) {
      throw new Error('no film on the screen');
    }
    return showing;
  }

  /** Offers the film before a match and tells whether that match may start. */
  function offer(): { mayStart: () => boolean } {
    let started = false;
    const shown = tutorial.beforeMatch();
    if (shown === null) {
      throw new Error('the film was not due');
    }
    void shown.then(() => {
      started = true;
    });
    return { mayStart: () => started };
  }

  beforeEach(() => localStorage.clear());

  it.each<FilmEnding>(['watched', 'skipped', 'failed'])(
    'shows a new player the film before the match, which starts once it %s',
    async (ending) => {
      stage();

      const match = offer();

      expect(film().id).toBe('tutorial');
      await settle();
      expect(match.mayStart()).toBe(false);

      screen.finish(film(), ending);
      await settle();

      expect(match.mayStart()).toBe(true);
    }
  );

  it.each<FilmEnding>(['watched', 'skipped'])(
    'remembers on the device that the film was %s',
    (ending) => {
      stage();
      offer();

      screen.finish(film(), ending);

      expect(settings.value('tutorialFilmSeen')).toBe(true);
      expect(
        JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')
      ).toMatchObject({ tutorialFilmSeen: true });
    }
  );

  it('offers the film no more once the device has shown it', () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ tutorialFilmSeen: true })
    );
    stage();

    expect(tutorial.beforeMatch()).toBeNull();
    expect(screen.showing()).toBeNull();
  });

  it('does not hold the next match up again after a film that failed', () => {
    stage();
    offer();
    screen.finish(film(), 'failed');

    expect(tutorial.beforeMatch()).toBeNull();
    // A later visit may still show it.
    expect(settings.value('tutorialFilmSeen')).toBe(false);
  });

  it('remembers the failed try for a stage built anew in the same visit', () => {
    stage();
    offer();
    screen.finish(film(), 'failed');

    expect(TestBed.inject(FilmSession).tutorialOffered).toBe(true);
  });

  it('does not hold up a player who has played before', () => {
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ totals: { matchXp: 10 } })
    );
    stage();

    expect(tutorial.beforeMatch()).toBeNull();
    expect(settings.value('tutorialFilmSeen')).toBe(false);
  });

  it('waits for no storage: unknown progress means no film', () => {
    stage([{ provide: GameStorage, useValue: new LateGameStorage() }]);

    expect(tutorial.beforeMatch()).toBeNull();
  });

  it('waits for no storage: unknown settings mean no film', () => {
    stage([{ provide: DeviceStorage, useValue: new LateGameStorage() }]);

    expect(tutorial.beforeMatch()).toBeNull();
  });

  it('does not start by itself where the system asks for less motion', () => {
    const restore = stubReducedMotion(true);
    stage();

    expect(tutorial.beforeMatch()).toBeNull();
    restore();
  });

  it('is not used up on a stage that cannot show a film', () => {
    TestBed.configureTestingModule({ providers: [FilmScreen, TutorialFilm] });
    screen = TestBed.inject(FilmScreen);
    tutorial = TestBed.inject(TutorialFilm);

    expect(tutorial.beforeMatch()).toBeNull();

    screen.attach();

    expect(tutorial.beforeMatch()).not.toBeNull();
  });

  describe('watched from "How to play"', () => {
    it('counts as shown: no film before the first match', async () => {
      stage();

      void screen.play('tutorial');
      screen.finish(film(), 'watched');
      await settle();

      expect(settings.value('tutorialFilmSeen')).toBe(true);
      expect(tutorial.beforeMatch()).toBeNull();
    });

    it('leaves it open when another film was watched', () => {
      stage();

      void screen.play('intro');
      screen.finish(film(), 'watched');

      expect(settings.value('tutorialFilmSeen')).toBe(false);
    });

    it('keeps it shown when the stored settings answer only later', () => {
      const storage = new LateGameStorage({
        [SETTINGS_STORAGE_KEY]: { sound: false },
      });
      stage([{ provide: DeviceStorage, useValue: storage }]);

      void screen.play('tutorial');
      screen.finish(film(), 'skipped');
      storage.flush();
      storage.flush();

      expect(settings.value('tutorialFilmSeen')).toBe(true);
      expect(settings.value('sound')).toBe(false);
    });
  });
});
