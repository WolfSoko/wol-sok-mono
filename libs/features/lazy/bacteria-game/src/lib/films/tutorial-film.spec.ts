import { type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { MissionId } from '@wolsok/feat-shared-bacteria-engine';
import { earnXp } from '../../testing/earn-xp';
import { settle } from '../../testing/fullscreen-stubs';
import { LateGameStorage } from '../../testing/late-game-storage';
import { stubReducedMotion } from '../../testing/media-stubs';
import type { PlayKind } from '../flow/play-modes';
import { GameSettingsService, SETTINGS_STORAGE_KEY } from '../settings.service';
import { GameStorage } from '../storage/game-storage';
import { DeviceStorage } from '../storage/device-storage';
import { type FilmEnding, FilmScreen, type FilmShowing } from './film-screen';
import { FilmSession } from './film-session';
import { TutorialFilm } from './tutorial-film';
import {
  isTutorialMission,
  TUTORIAL_KINDS,
  TUTORIAL_MISSIONS,
} from './tutorial-missions';

describe('the tutorial film’s missions', () => {
  it('are the training’s first two: steering and feeding', () => {
    expect(TUTORIAL_MISSIONS).toEqual(['steer', 'feed']);
  });

  it.each<[MissionId | null, boolean]>([
    ['steer', true],
    ['feed', true],
    ['boost', false],
    ['fight', false],
    [null, false],
  ])('tells whether %s is one of them', (mission, expected) => {
    expect(isTutorialMission(mission)).toBe(expected);
  });
});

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

  /** The player has played before: they hold XP. */
  function withXp(): void {
    earnXp(10);
  }

  /** The film's answer before a campaign match on a level. */
  function beforeLevel(): Promise<void> | null {
    return tutorial.beforeMatch({ kind: 'campaign', mission: null });
  }

  /** The film's answer before a training mission. */
  function beforeMission(mission: MissionId): Promise<void> | null {
    return tutorial.beforeMatch({ kind: 'training', mission });
  }

  /** The film on the screen. */
  function film(): FilmShowing {
    const showing = screen.showing();
    if (showing === null) {
      throw new Error('no film on the screen');
    }
    return showing;
  }

  /**
   * Offers the film before a match - a training mission, or a campaign
   * match on a level - and tells whether that match may start.
   */
  function offer(mission: MissionId | null = null): {
    mayStart: () => boolean;
  } {
    let started = false;
    const shown = mission === null ? beforeLevel() : beforeMission(mission);
    if (shown === null) {
      throw new Error('the film was not due');
    }
    void shown.then(() => {
      started = true;
    });
    return { mayStart: () => started };
  }

  beforeEach(() => localStorage.clear());

  it.each<FilmEnding>(['watched', 'skipped', 'failed', 'closed'])(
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

    expect(beforeLevel()).toBeNull();
    expect(beforeMission('steer')).toBeNull();
    expect(screen.showing()).toBeNull();
  });

  describe('taken off the screen by the game', () => {
    it('is not counted as seen: an online start that came in is no skip of the player’s', () => {
      stage();
      offer();

      screen.close();

      expect(settings.value('tutorialFilmSeen')).toBe(false);
    });

    it('comes again before the next match', () => {
      stage();
      offer();
      screen.close();

      expect(beforeLevel()).not.toBeNull();
    });
  });

  describe('that failed', () => {
    it('does not hold the next match up again', () => {
      stage();
      offer('steer');
      screen.finish(film(), 'failed');

      expect(beforeMission('steer')).toBeNull();
      expect(beforeLevel()).toBeNull();
      // A later visit may still show it.
      expect(settings.value('tutorialFilmSeen')).toBe(false);
    });

    it('is remembered for a stage built anew in the same visit', () => {
      stage();
      offer();
      screen.finish(film(), 'failed');

      expect(TestBed.inject(FilmSession).tutorialFailed).toBe(true);
    });
  });

  /** The film is the lesson of its two missions, whoever plays them. */
  describe('before its missions', () => {
    it.each(TUTORIAL_MISSIONS)(
      'plays before %s for a player who has played before but not seen it',
      (mission) => {
        withXp();
        stage();

        offer(mission);

        expect(film().id).toBe('tutorial');
      }
    );

    it('plays once: not again before the other mission', () => {
      withXp();
      stage();
      offer('steer');
      screen.finish(film(), 'skipped');

      expect(beforeMission('feed')).toBeNull();
    });

    it('plays without the stored progress: the mission asks for it, not the XP', () => {
      stage([{ provide: GameStorage, useValue: new LateGameStorage() }]);

      expect(beforeMission('steer')).not.toBeNull();
    });

    it.each<MissionId>(['boost', 'attack', 'fight'])(
      'does not hold up a player with XP before %s',
      (mission) => {
        withXp();
        stage();

        expect(beforeMission(mission)).toBeNull();
      }
    );

    it('still plays for a new player before any other mission', () => {
      stage();

      expect(beforeMission('boost')).not.toBeNull();
    });
  });

  /** The modes that have the film, and what a mission picked counts for. */
  describe('by the mode of the match', () => {
    const KINDS: readonly PlayKind[] = [
      'training',
      'campaign',
      'daily',
      'endless',
      'free',
      'two-players',
      'online',
    ];

    it('has the film in the training, the campaign and free play', () => {
      expect([...TUTORIAL_KINDS]).toEqual(['training', 'campaign', 'free']);
    });

    it.each(KINDS.filter((kind) => TUTORIAL_KINDS.has(kind)))(
      'shows a new player the film before a %s match',
      (kind) => {
        stage();

        expect(tutorial.beforeMatch({ kind, mission: 'boost' })).not.toBeNull();
        expect(film().id).toBe('tutorial');
      }
    );

    it.each(KINDS.filter((kind) => !TUTORIAL_KINDS.has(kind)))(
      'holds no %s match up, not even a new player’s with one of its missions picked',
      (kind) => {
        stage();

        expect(tutorial.beforeMatch({ kind, mission: 'steer' })).toBeNull();
        expect(screen.showing()).toBeNull();
      }
    );

    it.each(['campaign', 'free'] as const)(
      'takes the mission picked for the training’s only: none of a %s match',
      (kind) => {
        withXp();
        stage();

        expect(tutorial.beforeMatch({ kind, mission: 'steer' })).toBeNull();
      }
    );
  });

  it('does not hold up a player who has played before on the way to a level', () => {
    withXp();
    stage();

    expect(beforeLevel()).toBeNull();
    expect(settings.value('tutorialFilmSeen')).toBe(false);
  });

  it('waits for no storage: unknown progress means no film before a level', () => {
    stage([{ provide: GameStorage, useValue: new LateGameStorage() }]);

    expect(beforeLevel()).toBeNull();
  });

  it('waits for no storage: unknown settings mean no film', () => {
    stage([{ provide: DeviceStorage, useValue: new LateGameStorage() }]);

    expect(beforeLevel()).toBeNull();
    expect(beforeMission('steer')).toBeNull();
  });

  it('does not start by itself where the system asks for less motion', () => {
    const restore = stubReducedMotion(true);
    stage();

    expect(beforeLevel()).toBeNull();
    expect(beforeMission('feed')).toBeNull();
    restore();
  });

  it('is not used up on a stage that cannot show a film', () => {
    TestBed.configureTestingModule({ providers: [FilmScreen, TutorialFilm] });
    screen = TestBed.inject(FilmScreen);
    tutorial = TestBed.inject(TutorialFilm);

    expect(beforeLevel()).toBeNull();

    screen.attach();

    expect(beforeLevel()).not.toBeNull();
  });

  describe('watched from "How to play" or the mission list', () => {
    it('counts as shown: no film before the first match', async () => {
      stage();

      void screen.play('tutorial');
      screen.finish(film(), 'watched');
      await settle();

      expect(settings.value('tutorialFilmSeen')).toBe(true);
      expect(beforeLevel()).toBeNull();
      expect(beforeMission('steer')).toBeNull();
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
