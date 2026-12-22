import { type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type BotDifficulty,
  getLevel,
  type MedalAward,
} from '@wolsok/feat-shared-bacteria-engine';
import { aMatchRecord } from '@wolsok/feat-shared-bacteria-engine/testing';
import { settle } from '../../testing/fullscreen-stubs';
import { LateGameStorage } from '@wolsok/feat-bacteria-cloud/testing';
import { stubReducedMotion } from '../../testing/media-stubs';
import { PROGRESS_STORAGE_KEY, ProgressService } from '../progress.service';
import { GameStateService } from '../state/game-state.service';
import { GameStateStore } from '../state/game.states';
import { GameStorage } from '@wolsok/feat-bacteria-cloud';
import { FilmScreen } from './film-screen';
import {
  isFirstWin,
  VICTORY_FANFARE_MS,
  VICTORY_LEVEL_ID,
  VictoryFilm,
} from './victory-film';

/** What a win on the film's level earned, as the result screen gets it. */
function award(changes: Partial<MedalAward> = {}): MedalAward {
  return {
    record: aMatchRecord({ levelId: VICTORY_LEVEL_ID, difficulty: 'normal' }),
    medal: 'bronze',
    previousBest: null,
    hint: null,
    ...changes,
  };
}

describe('the victory film’s level', () => {
  it('is "22 · Bloodstream", a timed level', () => {
    const level = getLevel(VICTORY_LEVEL_ID);

    expect(level.id).toBe(VICTORY_LEVEL_ID);
    expect(level.name).toBe('22 · Bloodstream');
    expect(level.win?.kind).toBe('timed');
  });
});

describe('isFirstWin', () => {
  it('is true for a win on a level that held no medallion', () => {
    expect(isFirstWin(award(), { normal: 'bronze' })).toBe(true);
  });

  it('is true while the progress has not taken the medallion in yet', () => {
    expect(isFirstWin(award(), undefined)).toBe(true);
  });

  it('is false for a loss or a draw', () => {
    expect(isFirstWin(award({ medal: null }), undefined)).toBe(false);
  });

  it('is false for a match that earns no medallion at all', () => {
    expect(isFirstWin(null, undefined)).toBe(false);
  });

  it('is false for a win at a difficulty the level was won at before', () => {
    expect(
      isFirstWin(award({ medal: 'gold', previousBest: 'bronze' }), {
        normal: 'gold',
      })
    ).toBe(false);
  });

  it('is false for the first win at one difficulty after a win at another', () => {
    expect(isFirstWin(award(), { easy: 'silver', normal: 'bronze' })).toBe(
      false
    );
  });
});

describe('VictoryFilm', () => {
  let screen: FilmScreen;
  let victory: VictoryFilm;
  let store: GameStateStore;

  /** A stage with a film player, set up for the film's level against the computer. */
  function stage(providers: Provider[] = []): void {
    TestBed.configureTestingModule({
      providers: [FilmScreen, VictoryFilm, ...providers],
    });
    screen = TestBed.inject(FilmScreen);
    screen.attach();
    victory = TestBed.inject(VictoryFilm);
    store = TestBed.inject(GameStateStore);
    const gameState = TestBed.inject(GameStateService);
    gameState.setMode('vs-computer');
    gameState.setLevel(VICTORY_LEVEL_ID);
  }

  /** Ends a match on the film's level as the game does: judged and recorded. */
  function endMatch(won: boolean, difficulty: BotDifficulty = 'normal'): void {
    const earnings = TestBed.inject(ProgressService).recordMatch(
      aMatchRecord({ levelId: store.matchRules().levelId, difficulty, won })
    );
    store.update({ earnings });
  }

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => jest.useRealTimers());

  it('follows the first win on the level against the computer', () => {
    stage();

    endMatch(true);

    expect(store.matchRules()).toMatchObject({
      kind: 'vs-computer',
      levelId: VICTORY_LEVEL_ID,
    });
    expect(victory.epilogue()).not.toBeNull();
  });

  it('plays once the end’s fanfare has rung out, and resolves when it is over', async () => {
    stage();
    endMatch(true);
    let over = false;

    const epilogue = victory.epilogue();
    void epilogue?.().then(() => {
      over = true;
    });
    jest.advanceTimersByTime(VICTORY_FANFARE_MS - 1);
    await settle();
    expect(screen.showing()).toBeNull();

    jest.advanceTimersByTime(1);
    await settle();
    expect(screen.showing()?.id).toBe('victory');
    expect(over).toBe(false);

    screen.close();
    await settle();
    expect(over).toBe(true);
  });

  it('does not wait again for a fanfare the dust has outlasted', async () => {
    stage();
    endMatch(true);
    const epilogue = victory.epilogue();
    jest.advanceTimersByTime(VICTORY_FANFARE_MS);

    void epilogue?.();
    await settle();

    expect(screen.showing()?.id).toBe('victory');
  });

  it('follows no loss', () => {
    stage();

    endMatch(false);

    expect(victory.epilogue()).toBeNull();
  });

  it('follows no second win', () => {
    stage();
    endMatch(true);

    endMatch(true);

    expect(victory.epilogue()).toBeNull();
  });

  it('follows no win at another difficulty after the first', () => {
    stage();
    endMatch(true, 'easy');

    endMatch(true, 'hard');

    expect(victory.epilogue()).toBeNull();
  });

  it('follows no win of a player who won the level before the film existed', () => {
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ medals: { [VICTORY_LEVEL_ID]: { easy: 'gold' } } })
    );
    stage();

    endMatch(true);

    expect(victory.epilogue()).toBeNull();
  });

  it('follows no win on another level', () => {
    stage();
    TestBed.inject(GameStateService).setLevel('petri-dish');

    endMatch(true);

    expect(victory.epilogue()).toBeNull();
  });

  it.each([
    { kind: 'endless', levelId: VICTORY_LEVEL_ID, ranked: null },
    {
      kind: 'daily',
      day: '2026-11-30',
      levelId: VICTORY_LEVEL_ID,
      ranked: null,
    },
  ] as const)('follows no $kind match on the level', (next) => {
    stage();
    store.update({ next, earnings: { ...noEarnings(), award: award() } });

    expect(store.matchRules().levelId).toBe(VICTORY_LEVEL_ID);
    expect(victory.epilogue()).toBeNull();
  });

  it('follows no match between two players on the level', () => {
    stage();
    TestBed.inject(GameStateService).setMode('two-players');
    store.update({ earnings: { ...noEarnings(), award: award() } });

    expect(victory.epilogue()).toBeNull();
  });

  it('is left out while the stored progress is unknown: the win may not be the first', () => {
    stage([{ provide: GameStorage, useValue: new LateGameStorage() }]);

    endMatch(true);

    expect(victory.epilogue()).toBeNull();
  });

  it('does not start by itself where the system asks for less motion', () => {
    const restore = stubReducedMotion(true);
    stage();

    endMatch(true);

    expect(victory.epilogue()).toBeNull();
    restore();
  });

  it('holds no result up on a stage that cannot show a film', () => {
    stage();
    void screen.play('intro');

    endMatch(true);

    expect(victory.epilogue()).toBeNull();
  });

  describe('to watch again', () => {
    it('is locked until the level is won', () => {
      stage();
      expect(victory.unlocked()).toBe(false);

      endMatch(false);
      expect(victory.unlocked()).toBe(false);

      endMatch(true);
      expect(victory.unlocked()).toBe(true);
    });

    it('is open to a player who won the level on another device', () => {
      localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({ medals: { [VICTORY_LEVEL_ID]: { hard: 'bronze' } } })
      );
      stage();

      expect(victory.unlocked()).toBe(true);
    });
  });
});

/** A match's earnings but for its medallion. */
function noEarnings(): {
  achievements: [];
  xp: { parts: []; total: 0 };
  xpBefore: null;
  unlocked: [];
  cosmetics: [];
} {
  return {
    achievements: [],
    xp: { parts: [], total: 0 },
    xpBefore: null,
    unlocked: [],
    cosmetics: [],
  };
}
