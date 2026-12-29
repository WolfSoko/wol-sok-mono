import { inject, Injectable } from '@angular/core';
import type { GameStateState, OnlineSeat } from '../state/game.states';
import type { OnlineMatchStart, OnlinePlay } from '../state/online-play';
import { OnlineSeatSync } from './online-seat-sync';
import { RoomTally } from './room-tally';

/**
 * The online play the stage connects to the game's state: this device's
 * seat (`OnlineSeatSync`) and the wins of the room (`RoomTally`).
 */
@Injectable({ providedIn: 'root' })
export class OnlinePlayService implements OnlinePlay {
  private readonly seat = inject(OnlineSeatSync);
  private readonly tally = inject(RoomTally);

  public readonly changes$ = this.seat.changes$;

  public get connected(): boolean {
    return this.seat.connected;
  }

  public setupChanged(
    previous: GameStateState
  ): Partial<GameStateState> | null {
    return this.seat.setupChanged(previous);
  }

  public matchStart(seat: OnlineSeat): OnlineMatchStart | null {
    return this.seat.matchStart(seat);
  }

  public countWin(winner: 0 | 1 | null): void {
    this.tally.count(winner);
  }

  public leave(): void {
    this.seat.leave();
  }
}
