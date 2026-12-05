import { TestBed } from '@angular/core/testing';
import { EMPTY } from 'rxjs';
import { StageBusy } from '../busy/stage-busy';
import { RankedService } from '../ranked/ranked.service';
import { GameSettingsService } from '../settings.service';
import { GameStateService } from '../state/game-state.service';
import { STAGE_PROVIDERS } from '../stage-providers';
import { ArenaStage } from '../stage/arena-stage';
import { StageFullscreen } from '../stage/stage-fullscreen';
import { GameState, GameStateStore } from '../state/game.states';
import { LEVELS, replayOf } from '@wolsok/feat-shared-bacteria-engine';
import { PlayerStore } from '../state/player.store';
import { earnXp, progressWorth } from '../../testing/earn-xp';
import { PROGRESS_STORAGE_KEY } from '../progress.service';
import {
  settle,
  stubActivation,
  stubFullscreen,
} from '../../testing/fullscreen-stubs';
import { type FilmEnding, FilmScreen } from '../films/film-screen';
import { LabPass } from '../guest/lab-pass.service';
import { GameSoundService } from '../sound/game-sound.service';
import { ArenaChoice } from '../arena-choice';
import { CampaignService } from '../campaign.service';
import { PlayFlow } from './play-flow';

describe('PlayFlow', () => {
  let flow: PlayFlow;
  let store: GameStateStore;

  beforeEach(() => {
    localStorage.clear();
    stubFullscreen(null);
    stubActivation(false);
    TestBed.configureTestingModule({ providers: STAGE_PROVIDERS });
    flow = TestBed.inject(PlayFlow);
    store = TestBed.inject(GameStateStore);
  });

  /**
   * Holds the work a tap sets off behind the spinner, rather than waiting
   * out the frame.
   */
  function holdBusyWork(): Array<() => void | Promise<unknown>> {
    const held: Array<() => void | Promise<unknown>> = [];
    jest
      .spyOn(TestBed.inject(StageBusy), 'run')
      .mockImplementation((work) => held.push(work));
    return held;
  }

  /** Keeps `startGame` from starting a match, and gives back its spy. */
  function spyOnStart(): jest.SpyInstance {
    return jest.spyOn(flow, 'startGame').mockImplementation(() => undefined);
  }

  describe('the screens', () => {
    it('tells the Lab Pass when the player moves on to another screen', () => {
      TestBed.resetTestingModule();
      const labPass = { moveOn: jest.fn(), endOnboarding: jest.fn() };
      TestBed.configureTestingModule({
        providers: [
          ...STAGE_PROVIDERS,
          { provide: LabPass, useValue: labPass },
        ],
      });
      const screens = TestBed.inject(PlayFlow);
      TestBed.tick();
      labPass.moveOn.mockClear();

      screens.show('settings');
      TestBed.tick();
      expect(labPass.moveOn).toHaveBeenCalledTimes(1);

      // The same screen again is no move.
      screens.show('settings');
      TestBed.tick();
      expect(labPass.moveOn).toHaveBeenCalledTimes(1);
    });
  });

  describe('the Lab Pass welcome', () => {
    it('stays on the achievements and ends once the player leaves the profile', () => {
      const labPass = TestBed.inject(LabPass);
      flow.show('profile');
      TestBed.tick();
      labPass.startOnboarding();

      flow.show('achievements');
      TestBed.tick();
      expect(labPass.welcoming()).toBe(true);

      flow.back();
      TestBed.tick();
      expect(labPass.welcoming()).toBe(true);

      flow.back();
      TestBed.tick();
      expect(labPass.welcoming()).toBe(false);
    });
  });

  describe('the way back', () => {
    it('leads from a screen to where it was opened, with a step', () => {
      const navigate = jest.spyOn(TestBed.inject(GameSoundService), 'navigate');
      flow.show('profile');
      flow.show('achievements');
      navigate.mockClear();

      flow.back();
      expect(flow.screen()).toBe('profile');
      flow.back();
      expect(flow.screen()).toBe('menu');
      expect(navigate).toHaveBeenCalledTimes(2);
    });
  });

  describe('the settings pages', () => {
    it('opens the settings on their overview', () => {
      flow.show('settings');

      expect(flow.settingsPage()).toBeNull();
      expect(flow.backLabel()).toBe('Menu');
    });

    it('leads back from a page to the overview, then to the menu, with a step each', () => {
      const navigate = jest.spyOn(TestBed.inject(GameSoundService), 'navigate');
      flow.show('settings');
      navigate.mockClear();

      flow.openSettingsPage('display');
      expect(flow.settingsPage()).toBe('display');
      expect(flow.backLabel()).toBe('Settings');

      flow.back();
      expect(flow.screen()).toBe('settings');
      expect(flow.settingsPage()).toBeNull();
      expect(flow.backLabel()).toBe('Menu');

      flow.back();
      expect(flow.screen()).toBe('menu');
      expect(navigate).toHaveBeenCalledTimes(3);
    });

    it('starts on the overview again once the settings left the stage without another screen', () => {
      flow.show('settings');
      flow.openSettingsPage('display');
      TestBed.tick();

      // As a paused match resumed by its key: the screen stays the settings.
      flow.resetting.set(true);
      TestBed.tick();
      flow.resetting.set(false);
      TestBed.tick();

      expect(flow.screen()).toBe('settings');
      expect(flow.settingsPage()).toBeNull();
    });

    it('starts on the overview again when the settings open anew', () => {
      flow.show('settings');
      flow.openSettingsPage('sound');
      flow.show('menu');

      flow.show('settings');

      expect(flow.settingsPage()).toBeNull();
    });
  });

  describe('a new game', () => {
    it('sets the game up for the mode picked', () => {
      const settings = TestBed.inject(GameSettingsService);

      flow.setPlayKind('two-players');
      expect(store.snapshot().mode).toBe('two-players');

      flow.setPlayKind('free');
      expect(store.snapshot().mode).toBe('vs-computer');
      expect(settings.value('freePlay')).toBe(true);

      flow.setPlayKind('campaign');
      expect(settings.value('freePlay')).toBe(false);
    });
  });

  describe('a shared run', () => {
    const run = replayOf(
      {
        levelId: LEVELS[3].id,
        mode: 'vs-computer',
        difficulty: 'normal',
        colors: ['orange', 'blue'],
        headStart: 0,
        width: 320,
        height: 140,
        seed: 9,
      },
      'cpu',
      600,
      { steers: [[0, 0, 1, 0]], drags: [], boosts: [], weapons: [] }
    );

    it('starts a match against it on Fight it', async () => {
      store.update({ challenge: run });

      const held = holdBusyWork();
      flow.fightChallenge();
      await held[0]();

      expect(store.next()).toEqual({ kind: 'ghost', run });
      expect(store.challenge()).toBeNull();
      expect(store.level().id).toBe(LEVELS[3].id);
      expect(TestBed.inject(PlayerStore).entities()[1].name).toBe('Ghost');
    });

    it('lets it go on Not now', () => {
      store.update({ challenge: run });

      flow.dismissChallenge();

      expect(store.challenge()).toBeNull();
      expect(store.next().kind).toBe('setup');
    });
  });

  describe('a match started from a tap', () => {
    it('takes the screen on the tap, and sets the match up behind the spinner', async () => {
      const held = holdBusyWork();
      const fullscreen = jest
        .spyOn(TestBed.inject(StageFullscreen), 'requestNative')
        .mockImplementation(() => undefined);
      const start = spyOnStart();

      flow.startNewGame('campaign');

      expect(fullscreen).toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
      await held[0]();
      expect(start).toHaveBeenCalledTimes(1);
    });

    it('starts an online match on the tap, in step with the other device', () => {
      const held = holdBusyWork();
      const start = spyOnStart();

      flow.startNewGame('online');

      expect(start).toHaveBeenCalledTimes(1);
      expect(held).toEqual([]);
    });

    it('starts the next campaign match from the result screen at once', () => {
      const held = holdBusyWork();
      const start = spyOnStart();

      flow.playFurthestLevel();

      expect(start).toHaveBeenCalledTimes(1);
      expect(held).toEqual([]);
    });

    it("plays the campaign on Continue after free play, in the level's own arena (#3361)", () => {
      // Gold on Hourglass opens its arena.
      localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({ medals: { hourglass: { easy: 'gold' } } })
      );
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: STAGE_PROVIDERS });
      flow = TestBed.inject(PlayFlow);
      spyOnStart();
      const choice = TestBed.inject(ArenaChoice);
      flow.setPlayKind('free');
      TestBed.inject(GameStateService).setLevel(
        TestBed.inject(CampaignService).furthestLevel()
      );
      choice.pick('hourglass');
      expect(choice.drawn()).toBe('hourglass');

      flow.playFurthestLevel();

      expect(TestBed.inject(GameSettingsService).value('freePlay')).toBe(false);
      expect(flow.playKind()).toBe('campaign');
      expect(choice.drawn()).toBeNull();
    });

    it('stays busy until a daily match is under way', async () => {
      const held = holdBusyWork();
      let started = (): void => undefined;
      jest
        .spyOn(flow, 'playDaily')
        .mockImplementation(
          () => new Promise<void>((resolve) => (started = resolve))
        );

      flow.startNewGame('daily');
      let done = false;
      const work = Promise.resolve(held[0]()).then(() => (done = true));
      await Promise.resolve();

      expect(done).toBe(false);
      started();
      await work;
      expect(done).toBe(true);
    });
  });

  describe('the tutorial film before a match', () => {
    let films: FilmScreen;

    /** Ends the film on the screen as the player or the stage would. */
    function endFilm(ending: FilmEnding): void {
      const showing = films.showing();
      if (showing === null) {
        throw new Error('no film on the screen');
      }
      films.finish(showing, ending);
    }

    /** The player at the stage has played before: they hold XP. */
    function withXp(): void {
      TestBed.resetTestingModule();
      earnXp(10);
      TestBed.configureTestingModule({ providers: STAGE_PROVIDERS });
      flow = TestBed.inject(PlayFlow);
      store = TestBed.inject(GameStateStore);
      films = TestBed.inject(FilmScreen);
      films.attach();
    }

    // A stage with a film player on it; the player at it is new to the game.
    beforeEach(() => {
      films = TestBed.inject(FilmScreen);
      films.attach();
    });

    it.each(['campaign', 'free', 'training'] as const)(
      'shows a new player the film first on a %s start, then sets the match up',
      async (kind) => {
        const held = holdBusyWork();
        const start = spyOnStart();
        jest.spyOn(flow, 'playMission').mockImplementation(() => undefined);

        flow.startNewGame(kind);

        expect(films.showing()?.id).toBe('tutorial');
        expect(held).toEqual([]);

        endFilm('skipped');
        await settle();

        expect(held).toHaveLength(1);
        expect(start).not.toHaveBeenCalled();
      }
    );

    it('shows it before the campaign goes on from the main menu, too', async () => {
      const held = holdBusyWork();
      const start = spyOnStart();

      flow.continueCampaign();

      expect(films.showing()?.id).toBe('tutorial');

      endFilm('watched');
      await settle();
      await held[0]();

      expect(start).toHaveBeenCalledTimes(1);
    });

    it('takes the screen on the tap, before the film', () => {
      holdBusyWork();
      const fullscreen = jest
        .spyOn(TestBed.inject(StageFullscreen), 'requestNative')
        .mockImplementation(() => undefined);

      flow.startNewGame('campaign');

      expect(fullscreen).toHaveBeenCalledTimes(1);
    });

    it.each(['daily', 'endless', 'two-players'] as const)(
      'starts a %s match without it',
      (kind) => {
        const held = holdBusyWork();

        flow.startNewGame(kind);

        expect(films.showing()).toBeNull();
        expect(held).toHaveLength(1);
      }
    );

    it('starts the next match without it once the player has had it', async () => {
      const held = holdBusyWork();
      flow.startNewGame('campaign');
      endFilm('skipped');
      await settle();

      flow.startNewGame('campaign');

      expect(films.showing()).toBeNull();
      expect(held).toHaveLength(2);
    });

    it('drops a start that got through to the menu under a film', () => {
      const held = holdBusyWork();
      void films.play('intro');

      flow.startNewGame('daily');
      flow.continueCampaign();

      expect(held).toEqual([]);
    });

    it('starts nothing once another match began while the film played', async () => {
      const held = holdBusyWork();
      flow.startNewGame('campaign');

      // The host's online start came in, and the stage closed the film.
      store.update({ currentState: GameState.RUNNING });
      films.close();
      await settle();

      expect(held).toEqual([]);
    });

    it('starts nothing once the stage is gone: the player left the game during the film', async () => {
      const held = holdBusyWork();
      const start = spyOnStart();
      flow.startNewGame('campaign');
      expect(films.showing()?.id).toBe('tutorial');

      // The busy indicator, the game's state and its sound are the root's.
      TestBed.resetTestingModule();
      await settle();

      expect(held).toEqual([]);
      expect(start).not.toHaveBeenCalled();
    });

    /** The film is the lesson of the training's first two missions. */
    describe('before its training missions', () => {
      it.each(['steer', 'feed'] as const)(
        'plays before %s for a player who has played before, then starts the mission',
        async (mission) => {
          withXp();
          const held = holdBusyWork();
          const play = jest
            .spyOn(flow, 'playMission')
            .mockImplementation(() => undefined);
          flow.pickMission(mission);

          flow.startNewGame('training');

          expect(films.showing()?.id).toBe('tutorial');

          endFilm('watched');
          await settle();
          await held[0]();

          expect(play).toHaveBeenCalledWith(mission);
        }
      );

      it('starts the other mission without it afterwards', async () => {
        withXp();
        const held = holdBusyWork();
        flow.pickMission('steer');
        flow.startNewGame('training');
        endFilm('skipped');
        await settle();

        flow.pickMission('feed');
        flow.startNewGame('training');

        expect(films.showing()).toBeNull();
        expect(held).toHaveLength(2);
      });

      it.each(['boost', 'attack', 'fight'] as const)(
        'starts %s at once for a player who has played before',
        (mission) => {
          withXp();
          const held = holdBusyWork();
          flow.pickMission(mission);

          flow.startNewGame('training');

          expect(films.showing()).toBeNull();
          expect(held).toHaveLength(1);
        }
      );

      it.each(['campaign', 'free'] as const)(
        'starts a %s match at once for a player who has played before',
        (kind) => {
          withXp();
          const held = holdBusyWork();

          flow.startNewGame(kind);

          expect(films.showing()).toBeNull();
          expect(held).toHaveLength(1);
        }
      );
    });
  });

  /** A boss level's first match plays the boss's film first. */
  describe('the boss film before a match', () => {
    let films: FilmScreen;

    /**
     * A stage with a film player on it, for a player who has played up to
     * Meltdown: the level before it won, so the ladder has opened it.
     */
    function reachedMeltdown(): void {
      TestBed.resetTestingModule();
      const before =
        LEVELS[LEVELS.findIndex(({ id }) => id === 'meltdown') - 1];
      localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({
          ...progressWorth(100),
          medals: { [before.id]: { normal: 'gold' } },
        })
      );
      TestBed.configureTestingModule({ providers: STAGE_PROVIDERS });
      flow = TestBed.inject(PlayFlow);
      store = TestBed.inject(GameStateStore);
      films = TestBed.inject(FilmScreen);
      films.attach();
    }

    /** Sets the next match up on `levelId`, in `kind`. */
    function pick(kind: 'campaign' | 'free', levelId: string): void {
      flow.setPlayKind(kind);
      TestBed.inject(GameStateService).setLevel(levelId);
      TestBed.tick();
    }

    it.each(['campaign', 'free'] as const)(
      'shows the boss’s film first on a %s start on its level, then sets the match up',
      async (kind) => {
        reachedMeltdown();
        const held = holdBusyWork();
        const start = spyOnStart();
        pick(kind, 'meltdown');

        flow.startNewGame(kind);

        expect(films.showing()?.id).toBe('meltdown');
        expect(held).toEqual([]);

        films.close();
        await settle();
        await held[0]();

        expect(start).toHaveBeenCalledTimes(1);
      }
    );

    it('shows it before the campaign goes on from the main menu to the boss', async () => {
      reachedMeltdown();
      const held = holdBusyWork();

      flow.continueCampaign();

      expect(films.showing()?.id).toBe('meltdown');
      films.close();
      await settle();
      expect(held).toHaveLength(1);
    });

    it('starts the boss level at once once the device has shown its film', async () => {
      reachedMeltdown();
      const held = holdBusyWork();
      pick('free', 'meltdown');
      flow.startNewGame('free');
      const showing = films.showing();
      if (showing === null) {
        throw new Error('no film on the screen');
      }
      films.finish(showing, 'watched');
      await settle();

      flow.startNewGame('free');

      expect(films.showing()).toBeNull();
      expect(held).toHaveLength(2);
    });

    it('starts a match on a level without a boss at once', () => {
      reachedMeltdown();
      const held = holdBusyWork();
      pick('free', 'bloodstream');

      flow.startNewGame('free');

      expect(films.showing()).toBeNull();
      expect(held).toHaveLength(1);
    });

    it('starts a match for two on the boss level without it', () => {
      reachedMeltdown();
      const held = holdBusyWork();
      flow.setPlayKind('two-players');
      TestBed.inject(GameStateService).setLevel('meltdown');

      flow.startNewGame('two-players');

      expect(films.showing()).toBeNull();
      expect(held).toHaveLength(1);
    });

    it('shows a new player who picks the boss in free play the tutorial first: one film per start', () => {
      films = TestBed.inject(FilmScreen);
      films.attach();
      holdBusyWork();
      pick('free', 'meltdown');

      flow.startNewGame('free');

      expect(films.showing()?.id).toBe('tutorial');
    });
  });

  describe('a start that waits', () => {
    /** Holds the arena not ready yet, and gives back its release. */
    function holdArena(): () => void {
      let ready = (): void => undefined;
      jest
        .spyOn(TestBed.inject(ArenaStage), 'whenReady')
        .mockImplementation(() => new Promise<void>((done) => (ready = done)));
      return () => ready();
    }

    /** Holds the daily's ranked declaration, and gives back its answer. */
    function holdDeclaration(): () => void {
      const ranked = TestBed.inject(RankedService);
      jest.spyOn(ranked, 'wants').mockReturnValue(true);
      let answer = (): void => undefined;
      jest.spyOn(ranked, 'declareDaily').mockImplementation(
        () =>
          new Promise((done) => {
            answer = () => done(null as never);
          })
      );
      return () => answer();
    }

    it('starts the daily match once the arena is ready, not before', async () => {
      const ready = holdArena();
      const start = spyOnStart();

      const daily = flow.playDaily();
      await Promise.resolve();
      expect(start).not.toHaveBeenCalled();

      ready();
      await daily;
      expect(start).toHaveBeenCalledTimes(1);
    });

    it('starts nothing once another match started while the arena got ready', async () => {
      const ready = holdArena();
      const start = spyOnStart();

      const daily = flow.playDaily();
      store.update({ currentState: GameState.RUNNING });
      ready();
      await daily;

      expect(start).not.toHaveBeenCalled();
    });

    it('drops a declared start when a match came and went meanwhile', async () => {
      const answer = holdDeclaration();
      const start = spyOnStart();
      const play = jest.spyOn(TestBed.inject(GameStateService), 'playDaily');

      const daily = flow.playDaily();
      // A match is given up, and its arena clear again, before the answer.
      jest.spyOn(TestBed.inject(ArenaStage), 'vaporize').mockReturnValue(EMPTY);
      flow.resetGame$().subscribe();
      expect(flow.resetting()).toBe(false);
      answer();
      await daily;

      expect(play).not.toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
    });
  });

  describe('the countdown before a match', () => {
    it('offers no pause while the match counts down', () => {
      const pause = jest.spyOn(TestBed.inject(GameStateService), 'togglePause');
      store.update({ currentState: GameState.COUNTDOWN, countdown: 3 });

      flow.togglePause();

      expect(pause).not.toHaveBeenCalled();
      expect(store.snapshot().currentState).toBe(GameState.COUNTDOWN);
    });

    it('paints the start of the new match for the countdown', () => {
      const draw = jest.spyOn(TestBed.inject(ArenaStage), 'draw');
      jest
        .spyOn(TestBed.inject(GameStateService), 'startMatch')
        .mockImplementation(() =>
          store.update({ currentState: GameState.COUNTDOWN, countdown: 3 })
        );

      flow.startGame();

      expect(draw).toHaveBeenCalled();
    });
  });

  describe('giving a ranked match up', () => {
    function armed(): jest.SpyInstance {
      return jest.spyOn(flow, 'quitToMenu').mockImplementation(() => undefined);
    }

    it('quits on the second tap only, while the first is armed', () => {
      const quit = armed();

      flow.giveUp();
      expect(flow.giveUpArmed()).toBe(true);
      expect(quit).not.toHaveBeenCalled();

      flow.giveUp();
      expect(quit).toHaveBeenCalledTimes(1);
      expect(flow.giveUpArmed()).toBe(false);
    });

    it('does not carry a first tap over into the next match', () => {
      const quit = armed();
      jest
        .spyOn(TestBed.inject(GameStateService), 'startMatch')
        .mockImplementation(() => undefined);

      flow.giveUp();
      flow.startGame();
      expect(flow.giveUpArmed()).toBe(false);

      flow.giveUp();
      expect(quit).not.toHaveBeenCalled();
    });

    it('disarms by itself after a while', () => {
      const quit = armed();
      const timers = jest.spyOn(globalThis, 'setTimeout');

      flow.giveUp();
      const [disarm, ms] = timers.mock.calls.at(-1) ?? [];
      expect(ms).toBe(3_000);
      (disarm as () => void)();
      expect(flow.giveUpArmed()).toBe(false);

      flow.giveUp();
      expect(quit).not.toHaveBeenCalled();
      timers.mockRestore();
    });
  });
});
