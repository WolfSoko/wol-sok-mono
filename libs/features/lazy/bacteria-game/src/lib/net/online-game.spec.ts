import {
  cpuSimulation,
  matchChecksum,
  MatchEngine,
  onlineReplayId,
  parseReplay,
  planMatch,
  playReplay,
  Replay,
  REPLAY_VERSION,
} from '@wolsok/feat-shared-bacteria-engine';
import { GameReplays, onlineIdOf } from '@wolsok/feat-bacteria-cloud';
import { FakeGameReplays } from '@wolsok/feat-bacteria-cloud/testing';
import { TestBed } from '@angular/core/testing';
import { FakeOnlineMatch } from '../../testing/fake-online-match';
import { GameStateService } from '../state/game-state.service';
import { GameState, GameStateStore } from '../state/game.states';
import { MATCH_COUNTDOWN_SECONDS } from '../state/match-countdown';
import { MatchRecorder } from '../state/match-recorder';
import { PlayerService } from '../state/player.service';
import { PlayerStore } from '../state/player.store';
import { INPUT_DELAY_TICKS, Lockstep } from './lockstep';
import type { NetMessage, OnlineStart } from './net-message';
import { OnlineMatchService } from './online-match.service';
import { OnlinePlayService } from './online-play.service';
import { RoomTally } from './room-tally';

/** The specs drive the match tick by tick from its start. */
const NO_COUNTDOWN = { provide: MATCH_COUNTDOWN_SECONDS, useValue: 0 };

describe('GameStateService online', () => {
  let service: GameStateService;
  let store: GameStateStore;
  let playerStore: PlayerStore;
  let online: FakeOnlineMatch;
  let replays: FakeGameReplays;
  let recorder: MatchRecorder;

  beforeEach(() => {
    TestBed.resetTestingModule();
    online = new FakeOnlineMatch();
    replays = new FakeGameReplays();
    TestBed.configureTestingModule({
      providers: [
        { provide: OnlineMatchService, useValue: online },
        { provide: GameReplays, useValue: replays },
        NO_COUNTDOWN,
      ],
    });
    service = TestBed.inject(GameStateService);
    service.playOnline(TestBed.inject(OnlinePlayService));
    recorder = TestBed.inject(MatchRecorder);
    store = TestBed.inject(GameStateStore);
    playerStore = TestBed.inject(PlayerStore);
    service.setArenaSize(320, 180);
  });

  it('shares the setup and starts the match as the host', () => {
    service.setLevel('petri-dish');
    online.connect(0);

    expect(store.snapshot().online).toEqual({
      seat: 0,
      levelId: 'petri-dish',
      colors: store.snapshot().colors,
    });
    expect(online.share).toHaveBeenCalledWith({
      levelId: 'petri-dish',
      colors: store.snapshot().colors,
    });

    service.setLevel('serpentine');
    expect(online.share).toHaveBeenLastCalledWith(
      expect.objectContaining({ levelId: 'serpentine' })
    );

    service.start();

    expect(online.startMatch).toHaveBeenCalledWith(
      expect.objectContaining({ levelId: 'serpentine' })
    );
    expect(store.snapshot().currentState).toBe(GameState.RUNNING);
    const [you, opponent] = playerStore.entities();
    expect([you.name, you.isBot]).toEqual(['You', false]);
    expect([opponent.name, opponent.isBot]).toEqual(['Opponent', true]);
  });

  it('waits for the other device, and says so after a while', () => {
    online.connect(0);
    service.start();

    for (let frame = 0; frame < 30; frame++) {
      service.advance(320, 180, 1);
    }

    expect(TestBed.inject(PlayerService).tickCount).toBe(INPUT_DELAY_TICKS);
    expect(store.snapshot().waitingForPeer).toBe(true);
  });

  it('gives the match to the player left when the other one goes', () => {
    online.connect(1);
    online.pending = {
      start: {
        levelId: 'petri-dish',
        colors: ['orange', 'blue'],
        seed: 9,
        ruleset: 'cpu',
      },
      lockstep: new Lockstep(1, () => undefined),
    };
    service.start();
    expect(store.snapshot().currentState).toBe(GameState.RUNNING);

    online.events.next({ type: 'ended', reason: 'left' });

    const state = store.snapshot();
    expect(state.currentState).toBe(GameState.END);
    expect(state.endedBy).toBe('forfeit');
    expect(state.winner?.id).toBe(1);
    expect(state.earnings).toBeNull();
    expect(state.online).toBeNull();
  });

  it('remembers that the match ended online once the connection is gone', () => {
    online.connect(1);
    online.pending = {
      start: {
        levelId: 'petri-dish',
        colors: ['orange', 'blue'],
        seed: 9,
        ruleset: 'cpu',
      },
      lockstep: new Lockstep(1, () => undefined),
    };
    service.start();
    const playerService = TestBed.inject(PlayerService);
    const opponent = playerStore.entities().find((player) => player.isBot);
    jest.spyOn(playerService, 'canTick').mockReturnValue(true);
    jest.spyOn(playerService, 'tick').mockImplementation(() => undefined);
    jest
      .spyOn(playerService, 'outcome')
      .mockReturnValue({ winner: opponent ?? null, reason: 'annihilation' });
    service.advance(320, 180, 1);
    jest.restoreAllMocks();

    online.events.next({ type: 'ended', reason: 'left' });

    const state = store.snapshot();
    expect(state.endedBy).toBe('annihilation');
    expect(state.online).toBeNull();
    expect(state.endedOnline).toBe(true);
  });

  it('counts a desync as a match that ended online', () => {
    online.connect(1);
    online.pending = {
      start: {
        levelId: 'petri-dish',
        colors: ['orange', 'blue'],
        seed: 9,
        ruleset: 'cpu',
      },
      lockstep: new Lockstep(1, () => undefined),
    };
    service.start();
    jest
      .spyOn(TestBed.inject(PlayerService), 'desynced', 'get')
      .mockReturnValue(true);
    service.advance(320, 180, 1);
    jest.restoreAllMocks();

    expect(store.snapshot().endedBy).toBe('desync');
    expect(store.snapshot().endedOnline).toBe(true);
  });

  it('counts a forfeit as a match that ended online', () => {
    online.connect(1);
    online.pending = {
      start: {
        levelId: 'petri-dish',
        colors: ['orange', 'blue'],
        seed: 9,
        ruleset: 'cpu',
      },
      lockstep: new Lockstep(1, () => undefined),
    };
    service.start();

    online.events.next({ type: 'ended', reason: 'left' });

    expect(store.snapshot().endedOnline).toBe(true);
  });

  it("counts the room's result for the seat that won", () => {
    online.connect(1);
    online.pending = {
      start: {
        levelId: 'petri-dish',
        colors: ['orange', 'blue'],
        seed: 9,
        ruleset: 'cpu',
      },
      lockstep: new Lockstep(1, () => undefined),
    };
    service.start();

    online.events.next({ type: 'ended', reason: 'left' });

    expect(TestBed.inject(RoomTally).tally()).toEqual([0, 1]);
  });

  it('keeps the finished board under the result while the host picks the next level', () => {
    online.connect(0);
    store.update({ currentState: GameState.END });
    const init = jest.spyOn(TestBed.inject(PlayerService), 'init');

    service.setLevel('serpentine');

    expect(store.snapshot().online?.levelId).toBe('serpentine');
    expect(init).not.toHaveBeenCalled();
  });

  it('starts nothing as the guest until the host started', () => {
    online.connect(1);

    service.start();

    expect(store.snapshot().currentState).toBe(GameState.START);
  });

  it("spawns the board anew on the host's setup", () => {
    online.connect(1);
    const init = jest.spyOn(TestBed.inject(PlayerService), 'init');

    online.events.next({
      type: 'setup',
      setup: { levelId: 'serpentine', colors: ['green', 'purple'] },
    });

    expect(store.snapshot().online?.levelId).toBe('serpentine');
    expect(init).toHaveBeenCalledTimes(1);
  });

  it("spawns the board anew on the guest's colours, even for the same pair", () => {
    online.connect(0);
    const init = jest.spyOn(TestBed.inject(PlayerService), 'init');
    const { colors, online: seat } = store.snapshot();

    online.events.next({ type: 'colors', colors: [colors[1], colors[0]] });

    expect(store.snapshot().online).toBe(seat);
    expect(init).toHaveBeenCalledTimes(1);
  });

  describe('the life of a connection', () => {
    function guestStarts(): void {
      online.pending = {
        start: {
          levelId: 'serpentine',
          colors: ['green', 'pink'],
          seed: 9,
          ruleset: 'cpu',
        },
        lockstep: new Lockstep(1, () => undefined),
      };
      service.start();
    }

    it('tells nobody anything in a local game without a lobby', () => {
      service.setLevel('serpentine');
      service.setColors(['green', 'pink']);
      service.start();
      service.leaveOnline();

      expect(store.snapshot().online).toBeNull();
      expect(store.snapshot().currentState).toBe(GameState.RUNNING);
      expect(online.share).not.toHaveBeenCalled();
      expect(online.offerColors).not.toHaveBeenCalled();
      expect(online.startMatch).not.toHaveBeenCalled();
      expect(online.leave).not.toHaveBeenCalled();
      expect(TestBed.inject(RoomTally).tally()).toEqual([0, 0]);
    });

    it("plays the guest's match on the level, colours and seed the host started", () => {
      online.connect(1);
      const init = jest.spyOn(TestBed.inject(PlayerService), 'init');

      guestStarts();

      expect(store.snapshot().online).toEqual({
        seat: 1,
        levelId: 'serpentine',
        colors: ['green', 'pink'],
      });
      expect(init).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ seed: 9, ruleset: 'cpu' })
      );
    });

    it('leaves mid-match without a result, and back on the own setup', () => {
      service.setLevel('petri-dish');
      online.connect(1);
      guestStarts();

      service.leaveOnline();
      // What the real service tells as the connection goes.
      online.events.next({ type: 'ended', reason: 'left' });

      expect(online.leave).toHaveBeenCalledTimes(1);
      expect(store.snapshot().online).toBeNull();
      expect(store.snapshot().endedBy).toBeNull();
      expect(store.snapshot().levelId).toBe('petri-dish');
      expect(TestBed.inject(RoomTally).tally()).toEqual([0, 0]);
    });

    it('takes the other seat on a second connection, its tally back at nought', () => {
      online.connect(1);
      guestStarts();
      online.events.next({ type: 'ended', reason: 'lost' });
      expect(TestBed.inject(RoomTally).tally()).toEqual([0, 1]);

      online.connect(0);

      expect(store.snapshot().online?.seat).toBe(0);
      expect(TestBed.inject(RoomTally).tally()).toEqual([0, 0]);
      service.start();
      expect(online.startMatch).toHaveBeenCalledTimes(1);
      expect(store.snapshot().currentState).toBe(GameState.RUNNING);
    });

    it('counts a match won and a drawn one once each', () => {
      online.connect(0);
      const players = TestBed.inject(PlayerService);
      const end = (winner: 0 | null): void => {
        service.start();
        jest.spyOn(players, 'canTick').mockReturnValue(true);
        jest.spyOn(players, 'tick').mockImplementation(() => undefined);
        jest.spyOn(players, 'outcome').mockReturnValue({
          winner: winner === null ? null : playerStore.entities()[winner],
          reason: 'annihilation',
        });
        service.advance(320, 180, 1);
        jest.restoreAllMocks();
      };

      end(0);
      expect(TestBed.inject(RoomTally).tally()).toEqual([1, 0]);
      end(null);
      expect(TestBed.inject(RoomTally).tally()).toEqual([1, 0]);
    });
  });

  describe('the recording', () => {
    /** The guest's device: a plain engine and its lockstep, as in the lockstep spec. */
    interface Guest {
      lockstep: Lockstep;
      engine: MatchEngine;
      outbox: NetMessage[];
    }

    function deliver(outbox: NetMessage[], to: Lockstep): void {
      for (const message of outbox.splice(0)) {
        if (message.k === 'in') {
          to.putRemote(message.t, message);
        } else if (message.k === 'sum') {
          to.putRemoteSum(message.t, message.h);
        }
      }
    }

    it('records an online match that plays back the same, with the id both devices know', async () => {
      const hostOutbox: NetMessage[] = [];
      let guest: Guest | null = null;
      online.startMatch.mockImplementation((start: OnlineStart) => {
        const outbox: NetMessage[] = [];
        const lockstep = new Lockstep(1, (message) => outbox.push(message));
        const { spawns, options } = planMatch(
          {
            levelId: start.levelId,
            mode: 'two-players',
            difficulty: store.snapshot().difficulty,
            colors: start.colors,
            headStart: 0,
            width: 320,
            height: 180,
            seed: start.seed,
          },
          null,
          { seat: 1, drivers: lockstep.drivers() }
        );
        guest = {
          lockstep,
          engine: new MatchEngine(spawns, {
            ...options,
            simulation: cpuSimulation,
          }),
          outbox,
        };
        return new Lockstep(0, (message) => hostOutbox.push(message));
      });
      service.setLevel('petri-dish');
      online.connect(0);
      service.start();
      const host = online.startMatch.mock.results[0].value as Lockstep;
      const seed = online.startMatch.mock.calls[0][0].seed;
      const other = guest as unknown as Guest;

      for (let frame = 0; frame < 400; frame++) {
        store.update({
          keysPressed: frame < 150 ? ['KeyD', 'KeyS'] : ['KeyA'],
        });
        service.advance(320, 180, 1);
        if (other.lockstep.ready(other.engine.tickCount)) {
          other.lockstep.putLocal(
            other.engine.tickCount,
            { x: frame < 200 ? -1 : 1, y: 0.5 },
            frame === 90 ? { x: 100, y: 60 } : null,
            frame === 250
          );
          other.engine.tick(320, 180);
          other.lockstep.ticked(other.engine.tickCount, other.engine.players);
        }
        deliver(hostOutbox, other.lockstep);
        deliver(other.outbox, host);
      }
      online.events.next({ type: 'ended', reason: 'left' });
      await Promise.resolve();

      const recording = recorder.lastRecording();
      expect(recording).not.toBeNull();
      const replay = recording?.replay as Replay;
      expect(replay.header).toEqual(
        expect.objectContaining({
          version: REPLAY_VERSION,
          mode: 'two-players',
          headStart: 0,
          roomCode: 'K7QPXM',
          n: 1,
          seats: [{ isBot: false }, { isBot: false }],
          outcome: { endedBy: 'forfeit', winnerSeat: 0 },
        })
      );
      expect(parseReplay(replay, { stored: true })).toEqual(replay);
      // Both devices name the match alike.
      expect(onlineIdOf(replay)).toBe(onlineReplayId('K7QPXM', 1, seed));
      expect(recording?.id).toBe(onlineReplayId('K7QPXM', 1, seed));
      // Played again, it comes to the checksum the devices played.
      const played = playReplay(replay);
      expect(played?.ticks).toBe(replay.header.ticks);
      expect(played?.checksum).toBe(replay.header.checksum);
      expect(store.snapshot().lastReplay).toBe(replay);
      // The guest played the same match, as far as it got.
      expect(other.engine.tickCount).toBeGreaterThan(0);
      const guestReplay = playReplay({
        ...replay,
        header: { ...replay.header, ticks: other.engine.tickCount },
      });
      expect(guestReplay?.checksum).toBe(matchChecksum(other.engine.players));
    });
  });
});
