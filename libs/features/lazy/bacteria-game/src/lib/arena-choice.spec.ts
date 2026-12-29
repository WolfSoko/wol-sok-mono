import { TestBed } from '@angular/core/testing';
import { LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import { FakeOnlineMatch } from '../testing/fake-online-match';
import { ArenaChoice, type ArenaChoiceState, drawnArena } from './arena-choice';
import { PROGRESS_STORAGE_KEY } from './progress.service';
import { GameSettingsService } from './settings.service';
import { GameStateService } from './state/game-state.service';
import { GameStateStore } from './state/game.states';
import { OnlineMatchService } from './net/online-match.service';
import { OnlinePlayService } from './net/online-play.service';

const [FIRST, SECOND, THIRD] = LEVELS.map(({ id }) => id);

/** A free-play match on the first level, the third level's arena earned. */
const FREE: ArenaChoiceState = {
  kind: 'vs-computer',
  freePlay: true,
  setupLevelId: FIRST,
  playedLevelId: FIRST,
  online: null,
  pick: null,
  heard: null,
  locks: { [SECOND]: 'Gold on the second level' },
};

describe('drawnArena', () => {
  it("draws the level's own arena until one is picked", () => {
    expect(drawnArena(FREE)).toBeNull();
  });

  it('draws the arena picked for the level set', () => {
    expect(
      drawnArena({ ...FREE, pick: { levelId: FIRST, arena: THIRD } })
    ).toBe(THIRD);
  });

  it('forgets a pick made for another level', () => {
    expect(
      drawnArena({ ...FREE, pick: { levelId: SECOND, arena: THIRD } })
    ).toBeNull();
  });

  it('draws no arena the player has not earned', () => {
    expect(
      drawnArena({ ...FREE, pick: { levelId: FIRST, arena: SECOND } })
    ).toBeNull();
  });

  it("draws a campaign match in the level's own arena, whatever was picked", () => {
    expect(
      drawnArena({
        ...FREE,
        freePlay: false,
        pick: { levelId: FIRST, arena: THIRD },
      })
    ).toBeNull();
  });

  it.each(['daily', 'endless', 'training'] as const)(
    'keeps the pick in all of a %s run, which chooses no level of its own',
    (kind) => {
      expect(
        drawnArena({
          ...FREE,
          kind,
          freePlay: false,
          playedLevelId: SECOND,
          pick: { levelId: FIRST, arena: THIRD },
        })
      ).toBe(THIRD);
    }
  );

  it.each(['two-players', 'ghost'] as const)(
    'keeps the pick in a %s match on its level only',
    (kind) => {
      const pick = { levelId: FIRST, arena: THIRD };
      expect(drawnArena({ ...FREE, kind, freePlay: false, pick })).toBe(THIRD);
      // A ghost race or a challenge on another level: that level's own.
      expect(
        drawnArena({
          ...FREE,
          kind,
          freePlay: false,
          playedLevelId: SECOND,
          pick,
        })
      ).toBeNull();
    }
  );

  it("draws the host's pick at the host, for the room's level", () => {
    const online = {
      seat: 0 as const,
      levelId: SECOND,
      colors: ['orange', 'blue'] as [string, string],
    };
    expect(
      drawnArena({
        ...FREE,
        kind: 'online',
        online,
        pick: { levelId: SECOND, arena: THIRD },
      })
    ).toBe(THIRD);
    expect(
      drawnArena({
        ...FREE,
        kind: 'online',
        online,
        pick: { levelId: FIRST, arena: THIRD },
      })
    ).toBeNull();
  });

  it("draws the host's word at the guest, earned there or not, for its level only", () => {
    const online = {
      seat: 1 as const,
      levelId: FIRST,
      colors: ['orange', 'blue'] as [string, string],
    };
    const guest: ArenaChoiceState = { ...FREE, kind: 'online', online };
    expect(
      drawnArena({ ...guest, heard: { levelId: FIRST, arena: SECOND } })
    ).toBe(SECOND);
    expect(
      drawnArena({ ...guest, heard: { levelId: THIRD, arena: SECOND } })
    ).toBeNull();
    // Its own pick is no word of the host's.
    expect(
      drawnArena({ ...guest, pick: { levelId: FIRST, arena: THIRD } })
    ).toBeNull();
  });
});

describe('ArenaChoice', () => {
  let online: FakeOnlineMatch;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    online = new FakeOnlineMatch();
    TestBed.configureTestingModule({
      providers: [{ provide: OnlineMatchService, useValue: online }],
    });
  });

  function earnGold(levelId: string): void {
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ medals: { [levelId]: { easy: 'gold' } } })
    );
  }

  function create(): ArenaChoice {
    const choice = TestBed.inject(ArenaChoice);
    TestBed.inject(GameStateService).playOnline(
      TestBed.inject(OnlinePlayService)
    );
    TestBed.inject(GameSettingsService).set('freePlay', true);
    TestBed.inject(GameStateService).setLevel(FIRST);
    TestBed.tick();
    return choice;
  }

  it('picks an arena for the level set, which another level starts over from', () => {
    earnGold(THIRD);
    const choice = create();

    choice.pick(THIRD);
    expect(choice.picked()).toBe(THIRD);
    expect(choice.drawn()).toBe(THIRD);

    TestBed.inject(GameStateService).setLevel(SECOND);
    expect(choice.picked()).toBeNull();
    expect(choice.drawn()).toBeNull();

    TestBed.inject(GameStateService).setLevel(FIRST);
    expect(choice.picked()).toBeNull();
  });

  it('keeps nothing on the device', () => {
    earnGold(THIRD);
    create().pick(THIRD);

    const kept = Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.getItem(localStorage.key(index) ?? '')
    ).join();
    expect(kept).not.toContain(`"arena":"${THIRD}"`);
  });

  describe('online', () => {
    it('tells the guest what the host picked, and again for another level', () => {
      earnGold(THIRD);
      const choice = create();
      online.connect(0);
      TestBed.tick();
      expect(TestBed.inject(GameStateStore).online()?.levelId).toBe(FIRST);
      expect(online.sendArena).toHaveBeenLastCalledWith({
        levelId: FIRST,
        arena: null,
      });

      choice.pick(THIRD);
      TestBed.tick();
      expect(online.sendArena).toHaveBeenLastCalledWith({
        levelId: FIRST,
        arena: THIRD,
      });

      TestBed.inject(GameStateService).setLevel(SECOND);
      TestBed.tick();
      expect(online.sendArena).toHaveBeenLastCalledWith({
        levelId: SECOND,
        arena: null,
      });
    });

    it('tells the guest only an arena the host has earned, as it draws it itself', () => {
      const choice = create();
      online.connect(0);
      choice.pick(THIRD);
      TestBed.tick();

      expect(choice.drawn()).toBeNull();
      expect(online.sendArena).toHaveBeenLastCalledWith({
        levelId: FIRST,
        arena: null,
      });
    });

    it('tells the pick again to the next guest that connects', () => {
      earnGold(THIRD);
      const choice = create();
      online.connect(0);
      choice.pick(THIRD);
      TestBed.tick();

      // The guest goes, the room waits for the next one.
      online.lobby.update((lobby) => ({ ...lobby, phase: 'waiting' }));
      TestBed.tick();
      online.sendArena.mockClear();
      online.connect(0);
      TestBed.tick();

      expect(online.sendArena).toHaveBeenCalledWith({
        levelId: FIRST,
        arena: THIRD,
      });
    });

    it('tells a guest without the feature nothing', () => {
      const choice = create();
      online.peerFeatures.set(['room']);
      online.connect(0);
      choice.pick(null);
      TestBed.tick();

      expect(online.sendArena).not.toHaveBeenCalled();
    });

    it("keeps the host's word at the guest until the connection goes", () => {
      const choice = create();
      online.connect(1);
      online.events.next({
        type: 'arena',
        arena: { levelId: FIRST, arena: SECOND },
      });
      expect(choice.heard()).toEqual({ levelId: FIRST, arena: SECOND });

      online.events.next({ type: 'ended', reason: 'left' });
      expect(choice.heard()).toBeNull();
    });
  });
});
