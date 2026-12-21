import type { Colony } from '../bacteria-simulation';

/** A bacterium leaving its colony. */
export interface Removal {
  /** Index of the colony that is losing the bacterium. */
  victim: number;
  /** The bacterium's index in the victim's columns. */
  victimIndex: number;
}

/** A bacterium that dies this frame - and nobody captures it. */
export interface Death extends Removal {
  /** The bacterium's cell. */
  x: number;
  y: number;
}

/** A bacterium another colony killed this frame. */
export interface Capture extends Death {
  /** Index of the colony that killed it. */
  winner: number;
}

/**
 * Removes the bacteria in the lists from their colonies, keeping the order
 * of the rest. The indices are those before any removal.
 */
export function compact(
  colonies: readonly Colony[],
  ...lists: (readonly Removal[])[]
): void {
  // A mark per bacterium of each colony that lost any, by colony index.
  const removed = new Map<number, Uint8Array>();
  for (const list of lists) {
    for (const { victim, victimIndex } of list) {
      let marks = removed.get(victim);
      if (marks === undefined) {
        marks = new Uint8Array(colonies[victim].cells.length);
        removed.set(victim, marks);
      }
      marks[victimIndex] = 1;
    }
  }
  for (let colonyIndex = 0; colonyIndex < colonies.length; colonyIndex++) {
    const marks = removed.get(colonyIndex);
    if (marks !== undefined) {
      colonies[colonyIndex].cells.keep(marks);
    }
  }
}
