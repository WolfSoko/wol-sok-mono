import { EvolvedTraits } from '../evolution';
import { Cells } from '../cells';
import { PLAIN_TRAITS } from '../game-balance';
import { createBacteriaBlob, PlayerColorArray } from '../../match/player.model';

/**
 * The shapes the CPU simulation's modules share: a colony, its spawn, a
 * pellet, and what happened in a step. Re-exported by
 * `bacteria-simulation.ts`, their public home.
 */

/** A pellet of food. Feeding on it pushes a bacterium beyond its normal limit. */
export interface Nutrient {
  x: number;
  y: number;
  amount: number;
}

/** A colony owns the mutable bacteria of one player. */
export interface Colony {
  playerId: number;
  color: PlayerColorArray;
  /** Its bacteria, in columns - what the simulation walks. */
  cells: Cells;
  /** Enemy bacteria eaten since the game started. */
  captured: number;
  /** Own bacteria lost since the game started. */
  lost: number;
  /** Sum of the energy of all bacteria of this colony. */
  totalEnergy: number;
  /** Pellets it ate up since the game started - see `NutrientPellets.drain`. */
  pellets: number;
  /** How it plays differently from the balance - a boss's or evolved traits. */
  traits: EvolvedTraits;
}

export interface ColonySpawn {
  playerId: number;
  color: PlayerColorArray;
  x: number;
  y: number;
  radius: number;
  /** A boss's or evolved traits - plain when absent. */
  traits?: EvolvedTraits;
}

/**
 * What happened during one step - read by the sound, which has no business
 * looking into the grid itself.
 */
export interface StepEvents {
  /** Bacteria that changed sides or were eaten. */
  captures: number;
  /** Pellets that were eaten up. */
  pelletsEaten: number;
  /** Bacteria a closing gate or a sliding wall had no room left for. */
  crushed: number;
  /** Gates that slammed shut. */
  gatesClosed: number;
  /** Gates that started to warn that they are about to close. */
  gatesWarned: number;
}

/** A step in which nothing happened. */
export function noEvents(): StepEvents {
  return {
    captures: 0,
    pelletsEaten: 0,
    crushed: 0,
    gatesClosed: 0,
    gatesWarned: 0,
  };
}

/** The events of two steps together. */
export function addEvents(a: StepEvents, b: StepEvents): StepEvents {
  return {
    captures: a.captures + b.captures,
    pelletsEaten: a.pelletsEaten + b.pelletsEaten,
    crushed: a.crushed + b.crushed,
    gatesClosed: a.gatesClosed + b.gatesClosed,
    gatesWarned: a.gatesWarned + b.gatesWarned,
  };
}

/**
 * A fresh colony of a spawn: a blob of bacteria at full energy, nothing
 * captured, lost or eaten yet.
 */
export function spawnColony(spawn: ColonySpawn, maxEnergy: number): Colony {
  const cells = Cells.of(createBacteriaBlob(spawn.x, spawn.y, spawn.radius));
  return {
    playerId: spawn.playerId,
    color: spawn.color,
    cells,
    captured: 0,
    lost: 0,
    totalEnergy: cells.length * maxEnergy,
    pellets: 0,
    traits: spawn.traits ?? PLAIN_TRAITS,
  };
}

/** Sets a colony's total energy to the sum of its bacteria's. */
export function sumEnergy(colony: Colony): void {
  let totalEnergy = 0;
  const { energy, length } = colony.cells;
  for (let i = 0; i < length; i++) {
    totalEnergy += energy[i];
  }
  colony.totalEnergy = totalEnergy;
}
