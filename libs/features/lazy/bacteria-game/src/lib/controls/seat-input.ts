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

/** The steering inputs of each seat. */
export function steeringSets(
  table: ControlBindingsTable
): Readonly<Record<Seat, SteeringSet>> {
  const setOf = (seat: Seat): SteeringSet =>
    new Map(
      STEERING_ACTIONS.map((action) => [
        table[seat][action],
        DIRECTIONS[action],
      ])
    );
  return { left: setOf('left'), right: setOf('right') };
}

/**
 * The seats a human plays, by their place among `humanCount` humans: the
 * seats go to the humans in order, and the last human takes the seats past
 * them, so against the computer the right seat's inputs work as well as
 * the left one's. The one rule of seats and humans, for the steering and
 * for {@link firedBy}.
 */
export function seatsOf(index: number, humanCount: number): readonly Seat[] {
  return index === humanCount - 1
    ? SEATS.slice(index)
    : SEATS.slice(index, index + 1);
}

/** What an input fires, and for whom. */
export interface FiredControl {
  readonly human: Player;
  readonly action: 'boost' | 'weapon';
}

/**
 * The boost or weapon an input fires and the human it fires for, null for
 * an input bound to steering or to nothing.
 *
 * Null for a weapon as well when that human carries none, so the input
 * does what it did before there were weapons - only a match against the
 * computer on the ladder or a generated level arms anyone.
 */
export function firedBy(
  humans: readonly Player[],
  table: ControlBindingsTable,
  input: ControlInput
): FiredControl | null {
  const slot = bindingAt(table, input);
  if (slot === null || (slot.action !== 'boost' && slot.action !== 'weapon')) {
    return null;
  }
  const human = humans.find((_, index) =>
    seatsOf(index, humans.length).includes(slot.seat)
  );
  if (
    human === undefined ||
    (slot.action === 'weapon' && human.weapon == null)
  ) {
    return null;
  }
  return { human, action: slot.action };
}
