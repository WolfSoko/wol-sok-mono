import type { ArenaFixtures } from '../arena-fixtures';
import type { Colony } from '../bacteria-simulation';
import { ActiveEffect, WEAPON_EFFECTS, WeaponId } from '../evolution';
import { actsOn, anyCovers, covers, toughnessOf } from '../weapon-effects';
import { CpuGrid } from './cpu-grid';
import { leaveFood } from './nutrients';

/**
 * The weapons in the CPU simulation: which effects act on each colony in a
 * step, read by combat, division and movement, and the phage strike, which
 * turns enemy bacteria itself.
 */

/** The weapons' effects acting on one colony in a step. */
export interface WeaponHits {
  /** Times the pressure on its bacteria. */
  toughness: number;
  /** Enemies' toxin clouds. */
  toxins: ActiveEffect[];
  /** Enemies' cryo pulses. */
  cryo: ActiveEffect[];
  /** Enemies' phage strikes - a strike acts in one step only. */
  phages: ActiveEffect[];
  /** Its own agar blooms. */
  blooms: ActiveEffect[];
}

/**
 * The list of {@link WeaponHits} each weapon's effects go into - the shield
 * goes into none: it acts through the toughness.
 */
export const HIT_LISTS: Readonly<
  Partial<Record<WeaponId, Exclude<keyof WeaponHits, 'toughness'>>>
> = {
  'toxin-bomb': 'toxins',
  'cryo-pulse': 'cryo',
  'phage-strike': 'phages',
  'agar-bloom': 'blooms',
};

/** Times a bacterium's chance to divide from a bloom and a freeze. */
export function effectDivideFactor(
  x: number,
  y: number,
  blooms: readonly ActiveEffect[],
  cryo: readonly ActiveEffect[]
): number {
  return (
    (anyCovers(blooms, x, y) ? WEAPON_EFFECTS.agarBloomDivideFactor : 1) *
    (anyCovers(cryo, x, y) ? WEAPON_EFFECTS.cryoDivideFactor : 1)
  );
}

/**
 * Which effects act on each colony this step, by colony index, sorted in
 * one pass into lists kept from step to step - a plain match allocates
 * nothing here, and every list stays empty.
 */
export function weaponHits(
  colonies: readonly Colony[],
  effects: readonly ActiveEffect[],
  hits: WeaponHits[]
): readonly WeaponHits[] {
  const count = colonies.length;
  while (hits.length < count) {
    hits.push({ toughness: 1, toxins: [], cryo: [], phages: [], blooms: [] });
  }
  hits.length = count;
  for (let index = 0; index < count; index++) {
    const { playerId, traits } = colonies[index];
    const hit = hits[index];
    hit.toughness = toughnessOf(traits, effects, playerId);
    hit.toxins.length = 0;
    hit.cryo.length = 0;
    hit.phages.length = 0;
    hit.blooms.length = 0;
  }
  for (let e = 0; e < effects.length; e++) {
    const effect = effects[e];
    const list = HIT_LISTS[effect.weapon];
    if (list === undefined) {
      continue;
    }
    for (let index = 0; index < count; index++) {
      if (actsOn(effect, colonies[index].playerId)) {
        hits[index][list].push(effect);
      }
    }
  }
  return hits;
}

/**
 * Phages turn a share of the enemy bacteria in their circle - each one by
 * the simulation's own random numbers - into the striking colony's, with
 * the energy they have. They leave food behind as a capture does.
 */
export function strikePhages(
  grid: CpuGrid,
  colonies: readonly Colony[],
  hits: readonly WeaponHits[],
  arena: ArenaFixtures,
  random: () => number,
  feedEnergyPerCapture: number
): void {
  hits.forEach(({ phages }, victim) => {
    if (phages.length === 0) {
      return;
    }
    const colony = colonies[victim];
    // The striking colony of each phage, looked up once per strike.
    const strikers = phages.map((phage) =>
      colonies.findIndex(({ playerId }) => playerId === phage.owner)
    );
    const cells = colony.cells;
    const turned = new Uint8Array(cells.length);
    let turnedCount = 0;
    for (let i = 0; i < cells.length; i++) {
      const x = cells.x[i];
      const y = cells.y[i];
      let winner = -1;
      for (let p = 0; p < phages.length; p++) {
        if (covers(phages[p], x, y)) {
          winner = strikers[p];
          break;
        }
      }
      if (winner < 0 || random() >= WEAPON_EFFECTS.phageConvertShare) {
        continue;
      }
      turned[i] = 1;
      turnedCount++;
      colonies[winner].cells.push(x, y, cells.energy[i]);
      colonies[winner].captured++;
      colony.lost++;
      arena.events.captures++;
      grid.owner[y * grid.width + x] = winner;
      leaveFood(grid, x, y, winner, feedEnergyPerCapture);
    }
    if (turnedCount > 0) {
      cells.keep(turned);
    }
  });
}
