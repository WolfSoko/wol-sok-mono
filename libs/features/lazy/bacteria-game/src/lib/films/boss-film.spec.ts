import { type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import { settle } from '../../testing/fullscreen-stubs';
import { LateGameStorage } from '@wolsok/feat-bacteria-cloud/testing';
import { stubReducedMotion } from '../../testing/media-stubs';
import type { PlayKind } from '../flow/play-modes';
import { PROGRESS_STORAGE_KEY } from '../progress.service';
import { GameSettingsService, SETTINGS_STORAGE_KEY } from '../settings.service';
import { DeviceStorage } from '@wolsok/feat-bacteria-cloud';
import { BossFilm } from './boss-film';
import {
  BOSS_FILM_IDS,
  BOSS_FILM_KINDS,
  BOSS_FILM_LEVELS,
  BOSS_FILMS,
  type BossFilmId,
  bossFilmOf,
} from './boss-films';
import { FILMS } from './film-catalog';
import { type FilmEnding, FilmScreen, type FilmShowing } from './film-screen';
import { FilmSession } from './film-session';

/** Each boss level with its film. */
const BOSS_LEVELS = Object.entries(BOSS_FILMS) as [string, BossFilmId][];

describe('the boss films', () => {
  it('are one for each boss level of the campaign', () => {
    expect(Object.keys(BOSS_FILMS)).toEqual(
      LEVELS.filter((level) => level.boss !== undefined).map(
        (level) => level.id
      )
    );
  });

  it.each(BOSS_LEVELS)(
    'play %s from a file of its own name',
    (levelId, film) => {
      expect(FILMS[film].file).toBe(levelId);
      expect(BOSS_FILM_LEVELS[film]).toBe(levelId);
    }
  );

  it('belong to no other level', () => {
    expect(bossFilmOf('bloodstream')).toBeNull();
    expect(bossFilmOf('toString')).toBeNull();
    expect(bossFilmOf('patient-zero')).toBe('patientZero');
  });

  it('play before a match against the computer only, on the ladder or in free play', () => {
    expect([...BOSS_FILM_KINDS]).toEqual(['campaign', 'free']);
  });
});

describe('BossFilm', () => {
  let screen: FilmScreen;
  let boss: BossFilm;
  let settings: GameSettingsService;

  /** A stage with a film player on it. */
  function stage(providers: Provider[] = []): void {
    TestBed.configureTestingModule({
      providers: [FilmScreen, BossFilm, ...providers],
    });
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    boss = TestBed.inject(BossFilm);
    settings = TestBed.inject(GameSettingsService);
  }

  /** The film's answer before a campaign match on `levelId`. */
  function before(
    levelId: string,
    kind: PlayKind = 'campaign'
  ): Promise<void> | null {
    return boss.beforeMatch({ kind, levelId });
  }

  /** The film on the screen. */
  function film(): FilmShowing {
    const showing = screen.showing();
    if (showing === null) {
      throw new Error('no film on the screen');
    }
    return showing;
  }

  /** Offers the film before a match on `levelId`, and tells whether it may start. */
  function offer(levelId: string): { mayStart: () => boolean } {
    let started = false;
    const shown = before(levelId);
    if (shown === null) {
      throw new Error('the film was not due');
    }
    void shown.then(() => {
      started = true;
    });
    return { mayStart: () => started };
  }

  /** The device has shown these boss films already. */
  function seenOnDevice(films: readonly BossFilmId[]): void {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ bossFilmsSeen: films })
    );
  }

  beforeEach(() => localStorage.clear());

  it.each(BOSS_LEVELS)(
    'shows the film of %s before the level’s first match',
    (levelId, id) => {
      stage();

      offer(levelId);

      expect(film().id).toBe(id);
    }
  );

  it.each<FilmEnding>(['watched', 'skipped', 'failed', 'closed'])(
    'lets the match start once the film %s',
    async (ending) => {
      stage();

      const match = offer('meltdown');
      await settle();
      expect(match.mayStart()).toBe(false);

      screen.finish(film(), ending);
      await settle();

      expect(match.mayStart()).toBe(true);
    }
  );

  it.each<FilmEnding>(['watched', 'skipped'])(
    'remembers on the device that the film was %s, and shows it no more',
    (ending) => {
      stage();
      offer('patient-zero');

      screen.finish(film(), ending);

      expect(settings.value('bossFilmsSeen')).toEqual(['patientZero']);
      expect(
        JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')
      ).toMatchObject({ bossFilmsSeen: ['patientZero'] });
      expect(before('patient-zero')).toBeNull();
    }
  );

  it('keeps each boss’s film apart: the next boss still has its own', () => {
    seenOnDevice(['meltdown']);
    stage();

    expect(before('meltdown')).toBeNull();
    expect(before('leviathan')).not.toBeNull();
    expect(film().id).toBe('leviathan');

    screen.finish(film(), 'watched');

    expect(settings.value('bossFilmsSeen')).toEqual(['meltdown', 'leviathan']);
  });

  it.each(['petri-dish', 'bloodstream', 'quarantine'])(
    'holds no match on %s up: it has no boss',
    (levelId) => {
      stage();

      expect(before(levelId)).toBeNull();
      expect(screen.showing()).toBeNull();
    }
  );

  it.each<PlayKind>(['training', 'daily', 'endless', 'two-players', 'online'])(
    'holds no %s match on a boss level up',
    (kind) => {
      stage();

      expect(before('meltdown', kind)).toBeNull();
      expect(screen.showing()).toBeNull();
    }
  );

  it('plays before a match on the level in free play too', () => {
    stage();

    expect(before('leviathan', 'free')).not.toBeNull();
  });

  describe('taken off the screen by the game', () => {
    it('is not counted as seen, and comes again before the next match', () => {
      stage();
      offer('meltdown');

      screen.close();

      expect(settings.value('bossFilmsSeen')).toEqual([]);
      expect(before('meltdown')).not.toBeNull();
    });
  });

  /** Every film fails open: the match starts all the same. */
  describe('that cannot play', () => {
    it('does not hold the next match on its level up again in this visit', () => {
      stage();
      offer('meltdown');
      screen.finish(film(), 'failed');

      expect(before('meltdown')).toBeNull();
      expect(TestBed.inject(FilmSession).bossFilmsFailed.has('meltdown')).toBe(
        true
      );
      // A later visit may still show it.
      expect(settings.value('bossFilmsSeen')).toEqual([]);
    });

    it('leaves the other bosses’ films due', () => {
      stage();
      offer('meltdown');
      screen.finish(film(), 'failed');

      expect(before('patient-zero')).not.toBeNull();
    });

    it('starts the match at once on a stage that cannot show a film, and is not used up', () => {
      TestBed.configureTestingModule({ providers: [FilmScreen, BossFilm] });
      screen = TestBed.inject(FilmScreen);
      boss = TestBed.inject(BossFilm);

      expect(before('meltdown')).toBeNull();

      screen.attach();

      expect(before('meltdown')).not.toBeNull();
    });

    it('starts the match at once while another film shows', () => {
      stage();
      void screen.play('intro');

      expect(before('meltdown')).toBeNull();
    });

    it('waits for no storage: unknown settings mean no film', () => {
      stage([{ provide: DeviceStorage, useValue: new LateGameStorage() }]);

      expect(before('meltdown')).toBeNull();
    });

    it('does not start by itself where the system asks for less motion', () => {
      const restore = stubReducedMotion(true);
      stage();

      expect(before('meltdown')).toBeNull();
      restore();
    });
  });

  describe('watched from "How to play"', () => {
    it('counts as shown: no film before the level’s first match', async () => {
      stage();

      void screen.play('leviathan');
      screen.finish(film(), 'skipped');
      await settle();

      expect(before('leviathan')).toBeNull();
    });

    it('leaves the boss films open when another film was watched', () => {
      stage();

      void screen.play('victory');
      screen.finish(film(), 'watched');

      expect(settings.value('bossFilmsSeen')).toEqual([]);
    });
  });

  /** "How to play" lists a boss film once the player reached its level. */
  describe('on the list', () => {
    /** The level before `levelId` won: the ladder opens `levelId`. */
    function reach(levelId: string): void {
      const index = LEVELS.findIndex((level) => level.id === levelId);
      localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({
          medals: { [LEVELS[index - 1].id]: { normal: 'gold' } },
        })
      );
    }

    it.each(BOSS_FILM_IDS)(
      'is not offered before its level is reached: %s',
      (id) => {
        stage();

        expect(boss.unlocked(id)).toBe(false);
      }
    );

    it.each(BOSS_LEVELS)(
      'is offered once %s is open on the ladder',
      (levelId, id) => {
        reach(levelId);
        stage();

        expect(boss.unlocked(id)).toBe(true);
        // The finale's film waits for the finale.
        expect(boss.unlocked('leviathan')).toBe(levelId === 'leviathan');
      }
    );

    it('is offered once the device has shown it, the level locked or not', () => {
      seenOnDevice(['leviathan']);
      stage();

      expect(boss.unlocked('leviathan')).toBe(true);
      expect(boss.unlocked('meltdown')).toBe(false);
    });
  });
});
