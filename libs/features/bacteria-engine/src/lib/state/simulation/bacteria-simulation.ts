import { ActiveEffect } from './evolution';
import { GameBalance, gameBalance } from './game-balance';
import { Point } from '../geometry';
import { ArenaFixtures } from './arena-fixtures';
import {
  BlockCounts,
  ColonyLayer,
  ColonySummary,
  Simulation,
} from './simulation';
import { DynamicWall, GameMap } from '../levels/maps';
import { isBoosted, Player } from '../match/player.model';
import { CpuGrid } from './cpu/cpu-grid';
import { Capture, compact, Death, Removal } from './cpu/removals';
import {
  colonyLayers,
  countBlocks,
  nearestEnemy,
  summarize,
} from './cpu/simulation-view';
import { advanceDynamicWalls, stampWalls } from './cpu/walls';
import { buildGrid } from './cpu/occupancy';
import { updateNutrients } from './cpu/nutrients';
import { applyCaptures, clearDeaths, runCombat } from './cpu/combat';
import { divide } from './cpu/division';
import { move } from './cpu/movement';
import { attackOf } from './cpu/colony-rules';
import {
  Colony,
  ColonySpawn,
  Nutrient,
  spawnColony,
  StepEvents,
  sumEnergy,
} from './cpu/colony';
import { strikePhages, weaponHits, WeaponHits } from './cpu/weapon-strikes';

export { EMPTY_CELL, WALL_CELL } from './cpu/cpu-grid';
export {
  addEvents,
  noEvents,
  type Colony,
  type ColonySpawn,
  type Nutrient,
  type StepEvents,
} from './cpu/colony';
export {
  attackOf,
  colonyIntent,
  divideChanceOf,
  maxSteps,
  paceSteps,
  type ColonyIntent,
} from './cpu/colony-rules';

/**
 * Grid based bacteria war simulation.
 *
 * Everything happens on an occupancy grid, one bacterium per cell. A frame runs
 * in fixed phases so the outcome never depends on the order the players are
 * iterated in:
 *
 * 1. build the occupancy grid + the coarse enemy density field
 * 2. nutrients feed whoever stands on them
 * 3. combat - outnumbered bacteria lose energy, at zero they change sides
 * 4. division - well fed bacteria clone themselves into free space
 * 5. movement - follow your player, but hunt nearby enemies
 */
export class BacteriaSimulation implements Simulation {
  public readonly variant = 'cpu';
  private readonly balance: GameBalance;
  private readonly random: () => number;

  /** The grid and the fields every rule reads and writes. */
  private readonly grid = new CpuGrid();

  private colonies: Colony[] = [];
  /** The summaries as of the last step, built when first asked for. */
  private colonySummaries: ColonySummary[] | null = null;
  private colonyBlocks: BlockCounts | null = null;
  /**
   * The ticks run since `init` - only to stamp the block counts with, never
   * read by the war itself.
   */
  private ticks = 0;
  /** Match time, which drives the gates and the sliding walls. */
  private elapsedSec = 0;
  /** The part of a step each colony's flagella have made up - see `paceSteps`. */
  private paces: number[] = [];
  /** Which effects act on each colony, by colony index - kept from step to step. */
  private readonly hits: WeaponHits[] = [];
  /** The map, pellets, effects, moving walls and the tick's events. */
  private readonly arena: ArenaFixtures;

  constructor(
    balance: GameBalance = gameBalance,
    random: () => number = Math.random
  ) {
    this.balance = balance;
    this.random = random;
    this.arena = new ArenaFixtures(balance, random);
  }

  /**
   * Swaps the wall layout. The walls are stamped into the grid again right
   * away, so a map can be picked before the arena has its final size as well
   * as after.
   */
  public setMap(map: GameMap): void {
    if (this.arena.map === map) {
      return;
    }
    this.arena.setMap(map);
    this.stampWalls();
    this.reset();
  }

  /** The nutrient pellets currently on the map, for rendering. */
  public getNutrients(): Nutrient[] {
    return this.arena.pellets.nutrients;
  }

  public getActiveEffects(): readonly ActiveEffect[] {
    return this.arena.weaponEffects.active;
  }

  public addEffect(effect: ActiveEffect): void {
    this.arena.weaponEffects.add(effect);
  }

  /** The moving walls and gates as they stand right now, for rendering. */
  public getDynamicWalls(): readonly DynamicWall[] {
    return this.arena.dynamicWalls;
  }

  /** What happened during the last step. */
  public getEvents(): StepEvents {
    return this.arena.events;
  }

  /** Count, energy, score and centre of mass of every colony. */
  public summaries(): readonly ColonySummary[] {
    this.colonySummaries ??= summarize(this.grid, this.colonies);
    return this.colonySummaries;
  }

  public colonyLayers(boosts: ReadonlyMap<number, Point>): ColonyLayer[] {
    return colonyLayers(this.colonies, boosts);
  }

  /**
   * Counts the bacteria into blocks as big as the GPU simulation's - once
   * per tick at the most, and only when asked.
   */
  public blockCounts(): BlockCounts {
    this.colonyBlocks ??= countBlocks(
      this.grid,
      this.colonies,
      this.balance.influenceCellSize,
      this.ticks
    );
    return this.colonyBlocks;
  }

  /** The bacterium of another colony closest to a point, null without one. */
  public nearestEnemy(playerId: number, from: Point): Point | null {
    return nearestEnemy(this.colonies, playerId, from);
  }

  /** Nothing to free - everything lives on the JavaScript heap. */
  public dispose(): void {
    // The arrays go with the instance.
  }

  /** The live colonies, including their mutable bacteria, for rendering. */
  public getColonies(): readonly Colony[] {
    return this.colonies;
  }

  /** Replaces all colonies with a fresh blob per player. */
  public init(spawns: ColonySpawn[]): void {
    this.colonies = spawns.map((spawn) =>
      spawnColony(spawn, this.balance.maxEnergy)
    );
    this.colonySummaries = null;
    this.colonyBlocks = null;
    this.ticks = 0;
    this.elapsedSec = 0;
    this.arena.resetEvents();
    this.arena.weaponEffects.clear();
    this.paces = this.colonies.map(() => 0);
    this.stampWalls();
    this.reset();
  }

  /**
   * Reallocates the grids for a new arena size and rebuilds the wall mask.
   * A no-op when the size is unchanged.
   */
  public resize(width: number, height: number): void {
    if (!this.grid.resize(width, height, this.balance.influenceCellSize)) {
      return;
    }
    this.stampWalls();
    this.reset();
  }

  /** Rebuilds the pristine grid: empty everywhere but inside the walls. */
  private stampWalls(): void {
    stampWalls(this.grid, this.arena, this.elapsedSec);
  }

  /** Drops all nutrients and respawns a fresh set. */
  public reset(): void {
    this.arena.pellets.reset(
      this.grid.width,
      this.grid.height,
      this.grid.isOpen
    );
    if (this.grid.width === 0 || this.grid.height === 0) {
      return;
    }
    this.grid.owner.set(this.grid.baseOwner);
  }

  /**
   * Advances the war by one step. `players` only provides the crosshair each
   * colony moves towards - the bacteria themselves belong to the simulation.
   */
  public step(players: Player[], deltaTimeSec: number): void {
    // Reset before the guard: a frame that does nothing must not report the
    // last frame's events again.
    this.arena.resetEvents();
    this.colonySummaries = null;
    this.colonyBlocks = null;
    if (
      this.colonies.length === 0 ||
      this.grid.width === 0 ||
      deltaTimeSec <= 0
    ) {
      return;
    }

    this.ticks++;
    this.elapsedSec += deltaTimeSec;
    advanceDynamicWalls(this.grid, this.colonies, this.arena, this.elapsedSec);
    const effects = this.arena.weaponEffects.begin();

    const targets = this.colonies.map(
      (colony) =>
        players.find((player) => player.id === colony.playerId) ?? null
    );

    // A boosted colony hits harder - the factor is read per attacking colony
    // in the combat phase, so it is resolved once here.
    const attackFactor = new Float32Array(this.colonies.length);
    targets.forEach((target, index) => {
      attackFactor[index] = attackOf(
        this.balance,
        this.colonies[index].traits,
        isBoosted(target)
      );
    });

    const hits = weaponHits(this.colonies, effects, this.hits);

    this.buildGrid();
    this.updateNutrients(deltaTimeSec);
    const deaths: Death[] = [];
    const captures = this.runCombat(deltaTimeSec, attackFactor, deaths, hits);
    this.applyCaptures(captures);
    clearDeaths(this.grid, deaths);
    this.compact(captures, deaths);
    if (effects.length > 0) {
      strikePhages(
        this.grid,
        this.colonies,
        hits,
        this.arena,
        this.random,
        this.balance.feedEnergyPerCapture
      );
    }
    // Division and movement compete for the same free cells, so whoever is
    // handled first has an edge - shuffle to keep the colonies symmetric.
    this.divide(this.shuffled(), deltaTimeSec, hits);
    this.move(this.shuffled(), targets, deltaTimeSec, hits);
    this.arena.weaponEffects.end(deltaTimeSec);

    for (const colony of this.colonies) {
      sumEnergy(colony);
    }
  }

  /** The colonies in random order, so no colony is always handled first. */
  private shuffled(): Colony[] {
    const result = [...this.colonies];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  /** Rebuilds the occupancy and the coarse fields - a phase the CPU bench times. */
  private buildGrid(): void {
    buildGrid(this.grid, this.colonies);
  }

  /** Lets the pellets feed whoever stands on them - a phase the CPU bench times. */
  private updateNutrients(deltaTimeSec: number): void {
    updateNutrients(
      this.grid,
      this.colonies,
      this.arena,
      this.balance,
      deltaTimeSec
    );
  }

  /** The fight, bacterium by bacterium - a phase the CPU bench times. */
  private runCombat(
    deltaTimeSec: number,
    attackFactor: Float32Array,
    deaths: Death[],
    hits: readonly WeaponHits[]
  ): Capture[] {
    return runCombat(
      this.grid,
      this.colonies,
      hits,
      attackFactor,
      deaths,
      this.balance,
      deltaTimeSec
    );
  }

  /** Hands the killed to their killers - a phase the CPU bench times. */
  private applyCaptures(captures: Capture[]): void {
    applyCaptures(
      this.grid,
      this.colonies,
      captures,
      this.arena,
      this.balance,
      this.random
    );
  }

  /**
   * Removes the bacteria in the lists from their colonies - a phase of its
   * own, which the CPU bench times by name.
   */
  private compact(...lists: (readonly Removal[])[]): void {
    compact(this.colonies, ...lists);
  }

  /** Lets well fed bacteria divide - a phase the CPU bench times. */
  private divide(
    order: readonly Colony[],
    deltaTimeSec: number,
    hits: readonly WeaponHits[]
  ): void {
    divide(
      this.grid,
      this.colonies,
      order,
      hits,
      this.balance,
      this.random,
      deltaTimeSec
    );
  }

  /** Moves every bacterium - a phase the CPU bench times. */
  private move(
    order: readonly Colony[],
    targets: readonly (Player | null)[],
    deltaTimeSec: number,
    hits: readonly WeaponHits[]
  ): void {
    move(
      this.grid,
      this.colonies,
      order,
      targets,
      hits,
      this.paces,
      this.balance,
      this.random,
      deltaTimeSec
    );
  }
}
