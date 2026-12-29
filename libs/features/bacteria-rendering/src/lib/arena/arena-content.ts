import {
  type ColonyLook,
  DEFAULT_SCREEN_RESOLUTION,
  type GameBalance,
  isBoosted,
  NEUTRAL_LOOK,
  type Player,
  type Point,
  type Rect,
  type ScreenResolution,
  type Simulation,
  type WeaponFire,
} from '@wolsok/feat-shared-bacteria-engine';
import type { ArenaContent } from './arena-view.component';
import { frontBudget, type FrontLook } from './front-fx';
import type { PacedBlockSource } from './paced-block-source';
import { particleBudget } from './weapon-fx/particles';

/** What a frame of a match is drawn from - the game's or a replay's. */
export interface ArenaSource {
  players: readonly Player[];
  /** Where a player's crosshair stands in this frame. */
  crosshairAt(player: Player): Point;
  simulation: Simulation;
  /**
   * The simulation's block counts, paced - for the fronts, and for the
   * minimap where there is one, so the counts are taken once for both.
   * null where the fronts see no war now (a replay seeking).
   */
  blockReads: PacedBlockSource | null;
  walls: readonly Rect[];
  balance: GameBalance;
  /**
   * The look of each seat's colony, in seat order (`seatLooks`). The
   * colonies behind the seats are the neutral ones, in {@link NEUTRAL_LOOK}.
   */
  looks: readonly ColonyLook[];
  reducedMotion: boolean;
  /** The weapons fired since the frame before. */
  weaponFires: readonly WeaponFire[];
  seatColors: SeatColors;
  /** What the weapons' particles are budgeted for - the default without. */
  screenResolution?: ScreenResolution;
  /** How the fronts show who is winning - the default without. */
  frontLook?: FrontLook;
}

/** What the arena shows of a match in a frame, for the painter. */
export function arenaContent(source: ArenaSource): ArenaContent {
  const { players, simulation, balance, reducedMotion } = source;
  const drawn = players.map((player) => ({
    player,
    at: source.crosshairAt(player),
  }));
  const boosts = new Map(
    drawn
      .filter(({ player }) => isBoosted(player))
      .map(({ player, at }) => [player.id, at])
  );
  return {
    walls: source.walls,
    dynamicWalls: simulation.getDynamicWalls(),
    colonies: simulation.colonyLayers(boosts).map((layer, seat) => ({
      ...layer,
      look: source.looks[seat] ?? NEUTRAL_LOOK,
    })),
    reducedMotion,
    nutrients: simulation.getNutrients(),
    balance,
    cursors: drawn.map(({ player, at }) => ({
      ...at,
      color: player.color,
      boostLeft:
        isBoosted(player) && balance.boostDurationSec > 0
          ? player.boostActiveSec / balance.boostDurationSec
          : null,
    })),
    weaponFires: source.weaponFires,
    weaponEffects: simulation.getActiveEffects(),
    blockSource: source.blockReads,
    frontLook: source.frontLook,
    seatColors: source.seatColors.of(players),
    particleBudget: particleBudget(
      source.screenResolution ?? DEFAULT_SCREEN_RESOLUTION,
      reducedMotion
    ),
    frontBudget: frontBudget(
      source.screenResolution ?? DEFAULT_SCREEN_RESOLUTION
    ),
  };
}

/**
 * The seats' colours for the painter: a match keeps its colours, so the
 * map of the frame before is handed on until one of them is another.
 */
export class SeatColors {
  private colors = new Map<number, readonly number[]>();

  public of(
    players: readonly Player[]
  ): ReadonlyMap<number, readonly number[]> {
    const known = this.colors;
    if (
      known.size !== players.length ||
      players.some((player) => known.get(player.id) !== player.color)
    ) {
      this.colors = new Map(players.map((player) => [player.id, player.color]));
    }
    return this.colors;
  }
}
