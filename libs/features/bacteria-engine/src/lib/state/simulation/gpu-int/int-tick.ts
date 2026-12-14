import { IntMatchUniforms } from './int-uniforms';
import {
  beginIntClaimSteps,
  IntCombatUniforms,
  intClaimStep,
  intCombat,
  intCrush,
  intFeed,
  IntGrid,
  intHunt,
  intInfluence,
  INT_KIND,
  IntPassScratch,
  IntPassUniforms,
} from './int-reference';

/**
 * Everything one tick of the deterministic GPU simulation reads besides
 * the state (ADR 0015): the uniforms of its passes and how many steps they
 * take. A tick is a function of the state and these alone - what the CPU
 * makes of the reports is already folded into them, from the report of
 * `DETERMINISTIC_REPORT_LAG` ticks ago (see `int-readback.ts`).
 */
export interface IntTickInputs {
  pass: IntPassUniforms;
  combat: Omit<IntCombatUniforms, 'seed' | 'effects' | 'match'>;
  match: IntMatchUniforms;
  /** Claim and apply steps of moving - the most any colony takes. */
  moveSteps: number;
  /** Claim and apply steps of escaping a wall that moved, 0 for none. */
  escapeSteps: number;
}

/** What a tick leaves besides its state - see {@link intReferenceTick}. */
export interface IntTickTrace {
  /** The state right after combat, whose record the report counts. */
  combat: Uint16Array | null;
}

/**
 * One tick of the deterministic GPU simulation in TypeScript, in the order
 * `GridWar.step` runs its passes: the hunt, escaping a wall, crushing,
 * combat, feeding, division and the steps of moving. Returns the new state.
 * A `trace` gets the state after combat.
 *
 * This is the reference: every pass as its shader does it, over the whole
 * arena, into new arrays (the claim steps change the one feeding wrote, in
 * place), the grid's state left alone. It is what the GPU is checked
 * against; a match on the CPU plays `IntSparseTick`, which lands on the
 * same states from the bacteria alone.
 */
export function intReferenceTick(
  grid: IntGrid,
  inputs: IntTickInputs,
  scratch: IntPassScratch = new IntPassScratch(grid.width, grid.height),
  trace?: IntTickTrace
): Uint16Array {
  const { pass } = inputs;
  const blocksX = Math.ceil(grid.width / pass.cellSize);
  const blocksY = Math.ceil(grid.height / pass.cellSize);
  const hunt = intHunt(intInfluence(grid, pass.cellSize), blocksX, blocksY);
  // One grid for every pass, its state swapped in as the passes go.
  const shared: IntGrid = { ...grid };
  const at = (state: Uint16Array): IntGrid => {
    shared.state = state;
    return shared;
  };
  let state = grid.state;
  if (inputs.escapeSteps > 0) {
    // The steps run in place, so on a copy: the grid's state stays as it is.
    state = state.slice();
    beginIntClaimSteps(at(state), scratch);
    for (let step = 0; step < inputs.escapeSteps; step++) {
      intClaimStep(at(state), pass, hunt, INT_KIND.escape, step, scratch);
    }
  }
  state = intCrush(at(state));
  state = intCombat(at(state), {
    ...inputs.combat,
    seed: pass.seed,
    match: inputs.match,
    effects: pass.effects,
  });
  if (trace != null) {
    trace.combat = state;
  }
  // Feeding writes a state of its own, which the steps then change in place.
  state = intFeed(at(state), inputs.match.feed);
  beginIntClaimSteps(at(state), scratch);
  intClaimStep(at(state), pass, hunt, INT_KIND.divide, 0, scratch);
  for (let step = 0; step < inputs.moveSteps; step++) {
    intClaimStep(at(state), pass, hunt, INT_KIND.move, step, scratch);
  }
  return state;
}

/** Bacteria per colony, slot 0 first - what a report counts. */
export function intColonyCounts(
  state: ArrayLike<number>,
  colonies: number
): number[] {
  const counts = new Array<number>(colonies).fill(0);
  for (let at = 0; at < state.length; at += 4) {
    const owner = state[at];
    if (owner > 0 && owner <= colonies) {
      counts[owner - 1]++;
    }
  }
  return counts;
}
