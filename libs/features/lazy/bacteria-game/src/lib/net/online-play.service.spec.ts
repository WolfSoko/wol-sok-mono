import { TestBed } from '@angular/core/testing';
import { FakeOnlineMatch } from '../../testing/fake-online-match';
import { GameStateStore } from '../state/game.states';
import type { SeatChange } from '../state/online-play';
import { OnlineMatchService } from './online-match.service';
import { OnlinePlayService } from './online-play.service';
import { RoomTally } from './room-tally';

describe('OnlinePlayService', () => {
  let play: OnlinePlayService;
  let store: GameStateStore;
  let online: FakeOnlineMatch;

  beforeEach(() => {
    online = new FakeOnlineMatch();
    TestBed.configureTestingModule({
      providers: [{ provide: OnlineMatchService, useValue: online }],
    });
    store = TestBed.inject(GameStateStore);
    play = TestBed.inject(OnlinePlayService);
  });

  it('has nothing under way before a connection, nor anything to change', () => {
    expect(play.connected).toBe(false);
    expect(play.setupChanged(store.snapshot())).toBeNull();
  });

  it('hands on the seat a connection gave, and shares what its host changes', () => {
    const changes: SeatChange[] = [];
    play.changes$.subscribe((change) => changes.push(change));

    online.connect(0);

    expect(play.connected).toBe(true);
    const [change] = changes;
    expect(change.kind).toBe('patch');
    store.update(change.kind === 'patch' ? change.patch : {});

    const previous = store.snapshot();
    store.update({ levelId: 'serpentine' });
    expect(play.setupChanged(previous)?.online?.levelId).toBe('serpentine');
    expect(online.share).toHaveBeenLastCalledWith(
      expect.objectContaining({ levelId: 'serpentine' })
    );
  });

  it('starts the match of the seat, counts its win and leaves', () => {
    online.connect(0);
    const start = play.matchStart({
      seat: 0,
      levelId: 'petri-dish',
      colors: ['orange', 'blue'],
    });
    expect(start?.ref).toEqual({ roomCode: online.code, n: 1 });

    play.countWin(0);
    expect(TestBed.inject(RoomTally).tally()).toEqual([1, 0]);

    play.leave();
    expect(online.leave).toHaveBeenCalledTimes(1);
    expect(play.connected).toBe(false);
  });
});
