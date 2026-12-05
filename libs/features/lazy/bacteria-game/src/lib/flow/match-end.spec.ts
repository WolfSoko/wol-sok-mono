import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import type { AnimationState, WsThanosDirective } from '@wolsok/thanos';
import { EMPTY, Observable, Subject } from 'rxjs';
import { aMatchRecord } from '@wolsok/feat-shared-bacteria-engine/testing';
import { keyEvent, settle } from '../../testing/fullscreen-stubs';
import {
  FILM_START_TIMEOUT_MS,
  type FilmEnding,
  FilmScreen,
} from '../films/film-screen';
import { VICTORY_FANFARE_MS, VICTORY_LEVEL_ID } from '../films/victory-film';
import { GameHapticsService } from '../haptics.service';
import { HudState } from '../hud/hud-state';
import { PROGRESS_STORAGE_KEY, ProgressService } from '../progress.service';
import { ArenaChoice } from '../arena-choice';
import { GameSettingsService } from '../settings.service';
import { GameSoundService } from '../sound/game-sound.service';
import { StageInput } from '../stage/stage-input';
import { GameStateService } from '../state/game-state.service';
import { STAGE_PROVIDERS } from '../stage-providers';
import { ArenaStage, VAPORIZE_SLACK_MS } from '../stage/arena-stage';
import { GameState, GameStateStore } from '../state/game.states';
import { MatchEnd } from './match-end';
import { PlayFlow } from './play-flow';

describe('MatchEnd', () => {
  let matchEnd: MatchEnd;
  let flow: PlayFlow;
  let store: GameStateStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: STAGE_PROVIDERS });
    matchEnd = TestBed.inject(MatchEnd);
    flow = TestBed.inject(PlayFlow);
    store = TestBed.inject(GameStateStore);
    jest.spyOn(TestBed.inject(ArenaStage), 'vaporize').mockReturnValue(EMPTY);
  });

  it('starts the next match once the arena is clear', () => {
    const start = jest
      .spyOn(flow, 'startGame')
      .mockImplementation(() => undefined);

    matchEnd.onMatchEnd('again');

    expect(start).toHaveBeenCalledTimes(1);
  });

  it('leaves a match be that an online start began as the arena cleared', () => {
    const start = jest
      .spyOn(flow, 'startGame')
      .mockImplementation(() => undefined);
    // The online start waiting for the clear arena plays first.
    flow.arenaCleared$.subscribe(() =>
      store.update({ currentState: GameState.RUNNING })
    );

    matchEnd.onMatchEnd('again');

    expect(start).not.toHaveBeenCalled();
  });

  /**
   * A way on to a boss level against the computer plays the boss's film
   * first, begun on the tap, until the device has shown it.
   */
  describe('the boss film before a boss level', () => {
    let films: FilmScreen;
    let start: jest.SpyInstance;

    /** The level before `levelId` on the ladder. */
    function levelBefore(levelId: string): string {
      return LEVELS[LEVELS.findIndex((level) => level.id === levelId) - 1].id;
    }

    /** Ends the film on the screen as the player or the stage would. */
    function endFilm(ending: FilmEnding): void {
      const showing = films.showing();
      if (showing === null) {
        throw new Error('no film on the screen');
      }
      films.finish(showing, ending);
    }

    // A stage with a film player on it, against the computer in free play,
    // where every level is open.
    beforeEach(() => {
      films = TestBed.inject(FilmScreen);
      films.attach();
      TestBed.inject(GameSettingsService).set('freePlay', true);
      TestBed.inject(GameStateService).setMode('vs-computer');
      start = jest.spyOn(flow, 'startGame').mockImplementation(() => undefined);
    });

    it.each([
      ['meltdown', 'meltdown'],
      ['patient-zero', 'patientZero'],
      ['leviathan', 'leviathan'],
    ])(
      'plays the film of %s before "next level" starts it',
      async (levelId, id) => {
        TestBed.inject(GameStateService).setLevel(levelBefore(levelId));
        TestBed.tick();

        matchEnd.onMatchEnd('next');

        expect(films.showing()?.id).toBe(id);
        expect(store.snapshot().levelId).toBe(levelId);
        expect(start).not.toHaveBeenCalled();

        endFilm('skipped');
        await settle();

        expect(start).toHaveBeenCalledTimes(1);
      }
    );

    it('plays it before "again" on a boss level whose film was not had', async () => {
      TestBed.inject(GameStateService).setLevel('leviathan');
      TestBed.tick();

      matchEnd.onMatchEnd('again');

      expect(films.showing()?.id).toBe('leviathan');
      endFilm('watched');
      await settle();

      expect(start).toHaveBeenCalledTimes(1);
    });

    it('starts the match all the same when the film fails', async () => {
      TestBed.inject(GameStateService).setLevel(levelBefore('meltdown'));
      TestBed.tick();
      matchEnd.onMatchEnd('next');

      endFilm('failed');
      await settle();

      expect(start).toHaveBeenCalledTimes(1);
    });

    it('starts the level at once once the device has shown its film', async () => {
      TestBed.inject(GameStateService).setLevel('meltdown');
      TestBed.tick();
      matchEnd.onMatchEnd('again');
      endFilm('skipped');
      await settle();

      matchEnd.onMatchEnd('again');

      expect(films.showing()).toBeNull();
      expect(start).toHaveBeenCalledTimes(2);
    });

    it('starts the next level at once where it has no boss', () => {
      TestBed.inject(GameStateService).setLevel(LEVELS[0].id);
      TestBed.tick();

      matchEnd.onMatchEnd('next');

      expect(films.showing()).toBeNull();
      expect(start).toHaveBeenCalledTimes(1);
    });

    it('starts nothing once another match began while the film played', async () => {
      TestBed.inject(GameStateService).setLevel(levelBefore('meltdown'));
      TestBed.tick();
      matchEnd.onMatchEnd('next');

      // The host's online start came in, and the stage closed the film.
      store.update({ currentState: GameState.RUNNING });
      films.close();
      await settle();

      expect(start).not.toHaveBeenCalled();
    });

    it('starts nothing once the stage is gone: the player left the game during the film', async () => {
      TestBed.inject(GameStateService).setLevel(levelBefore('meltdown'));
      TestBed.tick();
      matchEnd.onMatchEnd('next');
      expect(films.showing()?.id).toBe('meltdown');

      TestBed.resetTestingModule();
      await settle();

      expect(start).not.toHaveBeenCalled();
    });
  });
});

/**
 * The end of a match turns the arena to dust first; its result shows only
 * once the dust settled, and the way on plays no second effect.
 */
describe('MatchEnd: the arena picked (#3361)', () => {
  let choice: ArenaChoice;

  beforeEach(() => {
    localStorage.clear();
    // Gold on the third level opens its arena.
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ medals: { [LEVELS[2].id]: { easy: 'gold' } } })
    );
    TestBed.configureTestingModule({ providers: STAGE_PROVIDERS });
    TestBed.inject(MatchEnd);
    jest.spyOn(TestBed.inject(ArenaStage), 'vaporize').mockReturnValue(EMPTY);
    const flow = TestBed.inject(PlayFlow);
    jest.spyOn(flow, 'startGame').mockImplementation(() => undefined);
    flow.setPlayKind('free');
    TestBed.inject(GameStateService).setLevel(LEVELS[0].id);
    choice = TestBed.inject(ArenaChoice);
    choice.pick(LEVELS[2].id);
  });

  it('keeps the pick for Again', () => {
    TestBed.inject(MatchEnd).onMatchEnd('again');

    expect(choice.picked()).toBe(LEVELS[2].id);
    expect(choice.drawn()).toBe(LEVELS[2].id);
  });

  it('starts the next level over on its own arena', () => {
    TestBed.inject(MatchEnd).onMatchEnd('next');

    expect(TestBed.inject(GameStateStore).levelId()).toBe(LEVELS[1].id);
    expect(choice.picked()).toBeNull();
    expect(choice.drawn()).toBeNull();
  });
});

describe('MatchEnd: the dust before the result', () => {
  let flow: PlayFlow;
  let store: GameStateStore;
  let gameState: GameStateService;
  let vaporized: Subject<AnimationState>;
  let runs: jest.Mock;

  /** Binds the stage to a host without a template, but for its effect. */
  function bindEffect(vaporize$: () => Observable<AnimationState>): void {
    TestBed.inject(ArenaStage).bind({
      arenaView: signal(undefined),
      ambienceCanvas: signal(undefined),
      minimapCanvas: signal(undefined),
      arenaFrame: () => undefined,
      thanos: () => ({ vaporize$ }) as unknown as WsThanosDirective,
      declaring: signal(false),
    });
  }

  /** Starts a match against the computer. */
  function matchOn(): void {
    gameState.setArenaSize(320, 140);
    gameState.setMode('vs-computer');
    gameState.start();
  }

  /** Ends the match as the game does, and lets the stage react to it. */
  function endMatch(): void {
    store.update({ currentState: GameState.END, endedBy: 'annihilation' });
    TestBed.tick();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: STAGE_PROVIDERS });
    TestBed.inject(MatchEnd);
    flow = TestBed.inject(PlayFlow);
    store = TestBed.inject(GameStateStore);
    gameState = TestBed.inject(GameStateService);
    vaporized = new Subject<AnimationState>();
    runs = jest.fn(() => vaporized);
    bindEffect(runs);
    matchOn();
  });

  it('shows the result only once the arena turned to dust', () => {
    endMatch();

    expect(runs).toHaveBeenCalledTimes(1);
    expect(flow.dissolving()).toBe(true);
    expect(flow.panel()).toBeNull();

    vaporized.complete();

    expect(flow.dissolving()).toBe(false);
    expect(flow.panel()).toBe('over');
  });

  it('plays the end of the match as the dust starts to blow', () => {
    const sound = jest.spyOn(TestBed.inject(GameSoundService), 'matchEnd');
    const buzz = jest.spyOn(TestBed.inject(GameHapticsService), 'matchEnd');

    endMatch();

    expect(sound).toHaveBeenCalledTimes(1);
    expect(buzz).toHaveBeenCalledTimes(1);
    expect(flow.panel()).toBeNull();
  });

  it.each(['again', 'menu', 'watch'] as const)(
    'goes on with %s at once, without a second effect',
    (action) => {
      endMatch();
      vaporized.complete();

      TestBed.inject(MatchEnd).onMatchEnd(action);

      expect(runs).toHaveBeenCalledTimes(1);
      expect(flow.resetting()).toBe(false);
    }
  );

  it('switches to the next level once the old arena is dust', () => {
    const hud = TestBed.inject(HudState);
    jest.spyOn(hud, 'upcomingLevel').mockReturnValue(LEVELS[1]);
    jest.spyOn(hud, 'upcomingLock').mockReturnValue(null);
    jest.spyOn(flow, 'startGame').mockImplementation(() => undefined);
    endMatch();
    vaporized.complete();

    TestBed.inject(MatchEnd).onMatchEnd('next');

    expect(store.snapshot().levelId).toBe(LEVELS[1].id);
    expect(runs).toHaveBeenCalledTimes(1);
  });

  it('lets a reset begun while the dust still blows wait for it', () => {
    endMatch();
    const done = jest.fn();

    flow.resetGame$().subscribe({ complete: done });
    expect(done).not.toHaveBeenCalled();
    vaporized.complete();

    expect(done).toHaveBeenCalled();
    expect(runs).toHaveBeenCalledTimes(1);
    expect(store.snapshot().currentState).toBe(GameState.START);
  });

  it('shows the result even when the effect fails', () => {
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    try {
      bindEffect(() => {
        throw new Error('no context');
      });

      endMatch();

      expect(flow.panel()).toBe('over');
      expect(consoleError).toHaveBeenCalledWith(
        'The arena could not be vaporized',
        expect.any(Error)
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it('shows the result at the deadline when the effect never ends', () => {
    jest.useFakeTimers();
    try {
      bindEffect(() => new Observable<AnimationState>());
      const ms = TestBed.inject(GameSettingsService).value('vaporizeMs');

      endMatch();
      jest.advanceTimersByTime(ms + VAPORIZE_SLACK_MS - 1);
      expect(flow.panel()).toBeNull();
      jest.advanceTimersByTime(2);

      expect(flow.panel()).toBe('over');
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the result without an effect while it is off', async () => {
    TestBed.inject(GameSettingsService).set('vaporize', 'off');

    endMatch();
    expect(flow.panel()).toBeNull();
    await Promise.resolve();

    expect(runs).not.toHaveBeenCalled();
    expect(flow.panel()).toBe('over');
  });

  it('takes no pause and no key of a match while the dust blows', () => {
    endMatch();
    const state = store.snapshot().currentState;

    flow.togglePause();
    TestBed.inject(StageInput).keyDown(keyEvent('p', document.body));

    expect(store.snapshot().currentState).toBe(state);
    // The HUD's pause and give-up buttons show only while a match runs.
    expect(TestBed.inject(HudState).running()).toBe(false);
    expect(flow.panel()).toBeNull();
  });

  it('still vaporizes on the reset when the match is given up', () => {
    flow.quitToMenu();
    TestBed.tick();

    expect(runs).toHaveBeenCalledTimes(1);
    expect(flow.dissolving()).toBe(false);
    expect(TestBed.inject(HudState).matchOver()).toBe(false);

    vaporized.complete();

    expect(flow.panel()).toBe('menu');
    expect(runs).toHaveBeenCalledTimes(1);
  });

  /**
   * The first win on the film's level plays its film between the dust and
   * the result.
   */
  describe('the film before the result', () => {
    let films: FilmScreen;

    /** Ends the match on the film's level as a win, judged and recorded. */
    function winTheFilmLevel(): void {
      const earnings = TestBed.inject(ProgressService).recordMatch(
        aMatchRecord({ levelId: VICTORY_LEVEL_ID })
      );
      store.update({
        currentState: GameState.END,
        endedBy: 'annihilation',
        earnings,
      });
      TestBed.tick();
    }

    // A stage with a film player on it, playing the film's level in free
    // play - a new player's ladder has not opened it yet.
    beforeEach(() => {
      jest.useFakeTimers();
      films = TestBed.inject(FilmScreen);
      films.attach();
      TestBed.inject(GameSettingsService).set('freePlay', true);
      gameState.setLevel(VICTORY_LEVEL_ID);
      TestBed.tick();
    });

    afterEach(() => jest.useRealTimers());

    it('plays once the dust settled and the fanfare rang out, and shows the result after it', async () => {
      winTheFilmLevel();
      expect(store.matchRules().levelId).toBe(VICTORY_LEVEL_ID);
      jest.advanceTimersByTime(VICTORY_FANFARE_MS);
      await settle();
      // The dust still blows: no film over it.
      expect(films.showing()).toBeNull();

      vaporized.complete();
      await settle();

      expect(films.showing()?.id).toBe('victory');
      expect(flow.panel()).toBeNull();

      films.close();
      await settle();

      expect(flow.dissolving()).toBe(false);
      expect(flow.panel()).toBe('over');
    });

    it('shows the result all the same when the film fails', async () => {
      winTheFilmLevel();
      vaporized.complete();
      jest.advanceTimersByTime(VICTORY_FANFARE_MS);
      await settle();
      const film = films.showing();
      expect(film?.id).toBe('victory');

      // The file never came: the screen's deadline ends the film.
      jest.advanceTimersByTime(FILM_START_TIMEOUT_MS);
      await settle();

      expect(films.showing()).toBeNull();
      expect(flow.panel()).toBe('over');
    });

    it('goes straight from the dust to the result after any other match', () => {
      endMatch();

      vaporized.complete();

      expect(films.showing()).toBeNull();
      expect(flow.panel()).toBe('over');
    });
  });
});
