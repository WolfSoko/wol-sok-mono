import { colonyOf, drawsOf, placesOf } from '../../../../testing/cpu-colonies';
import { ZONE_CODE } from '../../levels/zones';
import { createPlayer } from '../../match/player.model';
import { ActiveEffect } from '../evolution';
import { GameBalance, gameBalance } from '../game-balance';
import type { Colony } from './colony';
import { CpuGrid, WALL_CELL } from './cpu-grid';
import { move } from './movement';
import { buildGrid } from './occupancy';
import { weaponHits } from './weapon-strikes';

const WIDTH = 20;
const HEIGHT = 10;
const WALL_X = 10;

/** Moves one colony a frame towards the target, a wall down column 10. */
function moveOnce(
  colony: Colony,
  target: { x: number; y: number },
  draws: number[],
  options: {
    prepare?: (grid: CpuGrid) => void;
    /** Runs after the grid and its fields are built. */
    built?: (grid: CpuGrid) => void;
    effects?: ActiveEffect[];
    balance?: Partial<GameBalance>;
  } = {}
) {
  const balance = { ...gameBalance, ...options.balance };
  const grid = new CpuGrid();
  grid.resize(WIDTH, HEIGHT, 4);
  for (let y = 0; y < HEIGHT; y++) {
    grid.baseOwner[y * WIDTH + WALL_X] = WALL_CELL;
  }
  options.prepare?.(grid);
  const colonies = [colony, colonyOf(1, [])];
  buildGrid(grid, colonies);
  options.built?.(grid);
  const hits = weaponHits(colonies, options.effects ?? [], []);
  const player = createPlayer({ id: colony.playerId, ...target });
  const { random, used } = drawsOf(draws);
  move(
    grid,
    colonies,
    [colony],
    [player, null],
    hits,
    [0, 0],
    balance,
    random,
    0.1
  );
  return { grid, used: used() };
}

/** Draws that leave the course straight: no jitter. */
const STEADY = [0.5, 0.5];

describe('move', () => {
  it('walks the ray up to the wall, never through it', () => {
    const red = colonyOf(0, [[3, 5]]);

    const { used } = moveOnce(red, { x: 19, y: 5 }, STEADY);

    expect(placesOf(red)).toEqual([[9, 5]]);
    expect(used).toBe(2);
  });

  it('slides along the wall when blocked head on', () => {
    const red = colonyOf(0, [[9, 5]]);

    // The coin 0.1 tries along x first (the wall), then along y.
    moveOnce(red, { x: 19, y: 8 }, [...STEADY, 0.1]);

    expect(placesOf(red)).toEqual([[9, 6]]);
  });

  it('takes a random step when it can neither go on nor slide', () => {
    const red = colonyOf(0, [[9, 5]]);

    // Straight at the wall: no slide along y; draw 0 picks neighbour 0.
    const { used } = moveOnce(red, { x: 19, y: 5 }, [...STEADY, 0.1, 0]);

    expect(placesOf(red)).toEqual([[8, 4]]);
    expect(used).toBe(4);
  });

  it('draws nothing for a bacterium with no free cell around', () => {
    const red = colonyOf(0, [[3, 5]]);

    const { used } = moveOnce(red, { x: 19, y: 5 }, [], {
      prepare: (grid) => {
        for (const [dx, dy] of [
          [-1, -1],
          [0, -1],
          [1, -1],
          [-1, 0],
          [1, 0],
          [-1, 1],
          [0, 1],
          [1, 1],
        ]) {
          grid.baseOwner[(5 + dy) * WIDTH + 3 + dx] = WALL_CELL;
        }
      },
    });

    expect(used).toBe(0);
    expect(placesOf(red)).toEqual([[3, 5]]);
  });

  it('holds a bacterium on ice back by one draw', () => {
    const red = colonyOf(0, [[3, 5]]);

    const { used } = moveOnce(red, { x: 19, y: 5 }, [0.1], {
      prepare: (grid) => {
        grid.hasZones = true;
        grid.zone[5 * WIDTH + 3] = ZONE_CODE.ice;
      },
    });

    expect(used).toBe(1);
    expect(placesOf(red)).toEqual([[3, 5]]);
  });

  it('lets an enemy cryo pulse hold a bacterium back', () => {
    const red = colonyOf(0, [[3, 5]]);
    const cryo: ActiveEffect = {
      weapon: 'cryo-pulse',
      owner: 1,
      x: 3,
      y: 5,
      radius: 2,
      remainingSec: 1,
      durationSec: 1,
    };

    const { used } = moveOnce(red, { x: 19, y: 5 }, [0.1], {
      effects: [cryo],
    });

    expect(used).toBe(1);
    expect(placesOf(red)).toEqual([[3, 5]]);
  });

  /** Where (3, 5) ends heading right with this hunt in its coarse cell. */
  function huntedTo(huntX: number, huntY: number): [number, number][] {
    const red = colonyOf(0, [[3, 5]]);
    moveOnce(red, { x: 19, y: 5 }, STEADY, {
      built: (grid) => {
        const cell = grid.coarseRow[5] + grid.coarseColumn[3];
        grid.huntFieldX[cell] = huntX;
        grid.huntFieldY[cell] = huntY;
      },
    });
    return placesOf(red);
  }

  it('bends the course towards the enemies', () => {
    const [[, y]] = huntedTo(0, 1);

    expect(y).toBeGreaterThan(5);
  });

  it('never drags it back against its crosshair, only sideways', () => {
    // The backward part of (-0.6, 0.8) is dropped: it hunts as (0, 0.8).
    expect(huntedTo(-0.6, 0.8)).toEqual(huntedTo(0, 0.8));
    expect(huntedTo(-0.6, 0.8)).not.toEqual(huntedTo(0, 0));
  });
});
