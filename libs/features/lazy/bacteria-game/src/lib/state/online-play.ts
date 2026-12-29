import type {
  Player,
  Ruleset,
  SeatDriver,
  SteeringVector,
} from '@wolsok/feat-shared-bacteria-engine';
import type { Observable } from 'rxjs';
import type { GameStateState, OnlineSeat } from './game.states';

/** The room of an online match and its number there - with the seed, its replay's id. */
export interface OnlineMatchRef {
  roomCode: string;
  n: number;
}

/**
 * The lockstep of an online match as the match on the board needs it: the
 * inputs of both seats, tick by tick - see `Lockstep` in `net/`.
 */
export interface MatchLockstep {
  /** The seat of the player at this device - 0 for the host. */
  readonly localSeat: 0 | 1;
  /** True once the two devices played different matches. */
  readonly desynced: boolean;
  /** What drives both seats in the engine, read tick by tick. */
  drivers(): Map<number, SeatDriver>;
  /** True once both seats' inputs for `tick` are in. */
  ready(tick: number): boolean;
  /** Takes what the player at this device put in while `tick` is played. */
  putLocal(
    tick: number,
    push: SteeringVector,
    drag: { x: number; y: number } | null,
    boost: boolean
  ): void;
  /** Notes the match as it stands after `tick` ticks. */
  ticked(tick: number, players: readonly Player[]): void;
}

/**
 * What the online seat changed: a patch of the game's state - the seat,
 * the setup of the next match - after which the idle board is spawned
 * anew, a respawn alone, or the end of the connection.
 */
export type SeatChange =
  | { kind: 'patch'; patch: Partial<GameStateState> }
  | { kind: 'respawn' }
  | { kind: 'ended' };

/** An online match about to start: its seed, lockstep and agreed ruleset. */
export interface OnlineMatchStart {
  seed: number;
  lockstep: MatchLockstep;
  ruleset: Ruleset;
  /** Its room and number there - null before the room's first match. */
  ref: OnlineMatchRef | null;
  /** The seat to play it on - the guest's with the host's setup. */
  seat: OnlineSeat;
}

/**
 * Online play as the game's state needs it, connected by the stage with
 * `GameStateService.playOnline` and implemented by `OnlinePlayService` in
 * `net/`: `state/` imports nothing of `net/` (#3540).
 */
export interface OnlinePlay {
  /** The seat's changes, in the order they come. */
  readonly changes$: Observable<SeatChange>;
  /** True while an online connection is under way, or being made. */
  readonly connected: boolean;
  /**
   * Tells the other device what the setup now is, changed from `previous`.
   * Returns the patch of this device's seat - null when it stays as it is.
   */
  setupChanged(previous: GameStateState): Partial<GameStateState> | null;
  /** The online match to start on `seat` - null when there is none. */
  matchStart(seat: OnlineSeat): OnlineMatchStart | null;
  /** Counts a match of the room for the seat that won it, null for a draw. */
  countWin(winner: 0 | 1 | null): void;
  /** Leaves the connection. */
  leave(): void;
}
