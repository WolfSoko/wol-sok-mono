import type {
  Player,
  SteeringVector,
} from '@wolsok/feat-shared-bacteria-engine';
import {
  bindingAt,
  type ControlBindingsTable,
  type ControlInput,
  SEATS,
  type Seat,
  type SteeringAction,
  STEERING_ACTIONS,
} from './control-bindings';

/** The direction each steering action asks for, at unit length. */
const DIRECTIONS: Readonly<Record<SteeringAction, SteeringVector>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** A seat's steering inputs, each with the direction it asks for. */
export type SteeringSet = ReadonlyMap<ControlInput, SteeringVector>;

/** The steering inputs of each seat, in the order of {@link SEATS}. */
export function steeringSets(
  table: ControlBindingsTable
): readonly SteeringSet[] {
  return SEATS.map(
    (seat) =>
      new Map(
        STEERING_ACTIONS.map((action) => [
          table[seat][action],
          DIRECTIONS[action],
        ])
      )
  );
}

/**
 * The human whose boost or weapon an input fires, null for an input bound
 * to anything else. The seats go to the humans in order; with fewer humans
 * than seats the last human takes the rest, so against the computer the
 * right seat's inputs work as well as the left one's.
 *
 * Null for a weapon as well when that human carries none, so the input
 * does what it did before there were weapons - only a match against the
 * computer on the ladder or a generated level arms anyone.
 */
export function humanForInput(
  humans: readonly Player[],
  table: ControlBindingsTable,
  input: ControlInput,
  action: 'boost' | 'weapon'
): Player | null {
  const slot = bindingAt(table, input);
  if (slot === null || slot.action !== action) {
    return null;
  }
  const human = humanAtSeat(humans, slot.seat);
  if (action === 'weapon' && human?.weapon == null) {
    return null;
  }
  return human;
}

/** The human a seat belongs to - the last human takes the seats past them. */
function humanAtSeat(humans: readonly Player[], seat: Seat): Player | null {
  if (humans.length === 0) {
    return null;
  }
  return humans[Math.min(SEATS.indexOf(seat), humans.length - 1)];
}
