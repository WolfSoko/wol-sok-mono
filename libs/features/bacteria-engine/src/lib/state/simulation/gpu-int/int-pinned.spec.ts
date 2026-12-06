import {
  CROWDED,
  crowdedArena,
  crowdedInputs,
} from '../../../../testing/crowded-arena';
import { gameBalance } from '../game-balance';
import { WALL_BIT } from '../../levels/zones';
import {
  beginIntClaimSteps,
  INT_KIND,
  INT_RECORD,
  intClaimAndApply,
  intClaimStep,
  intCombat,
  intCrush,
  intFeed,
  IntGrid,
  intHunt,
  intInfluence,
  IntPassScratch,
  intStateHash,
} from './int-reference';
import { IntSparseTick } from './int-sparse-tick';
import { intReferenceTick } from './int-tick';
import { intMatchUniforms } from './int-uniforms';

/**
 * Pins what the integer reference computes on a crowded, irregular arena
 * (`crowdedArena`) to the hashes it gave before its passes were made faster
 * (#3065): every rewrite of a pass has to land on them byte for byte.
 */

const { width: WIDTH, height: HEIGHT, cellSize: CELL_SIZE } = CROWDED;
const inputs = crowdedInputs;
const match = intMatchUniforms(gameBalance);

function hunt(grid: IntGrid): Int32Array {
  return intHunt(
    intInfluence(grid, CELL_SIZE),
    Math.ceil(WIDTH / CELL_SIZE),
    Math.ceil(HEIGHT / CELL_SIZE)
  );
}

/** The shader's feeding, a gather over every cell's neighbours. */
function gatheredFeed(grid: IntGrid, feed: number): Uint16Array {
  const { width, height, state } = grid;
  const out = state.slice();
  const killer = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height
      ? 0
      : state[(y * width + x) * 4 + 3] & INT_RECORD.mask;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const owner = state[at];
      let food = killer(x, y) !== 0 ? feed : 0;
      for (let dy = -1; owner !== 0 && dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx !== 0 || dy !== 0) && killer(x + dx, y + dy) === owner) {
            food += feed;
          }
        }
      }
      out[at + 2] = Math.min(food, 0xffff);
    }
  }
  return out;
}

describe('the integer reference, pinned', () => {
  it('feeds as the shader gathers, up to the cap', () => {
    const grid = crowdedArena();
    for (const feed of [0, 1, 700, 0x3000, 0xffff, 0x10000]) {
      expect(intFeed(grid, feed)).toEqual(gatheredFeed(grid, feed));
    }
  });

  it('claims and applies each kind of step as before', () => {
    const grid = crowdedArena();
    const u = inputs(1).pass;
    const hashes = [INT_KIND.move, INT_KIND.escape, INT_KIND.divide].map(
      (kind) =>
        [0, 2].map((step) =>
          intStateHash(intClaimAndApply(grid, u, hunt(grid), kind, step))
        )
    );
    expect(hashes).toEqual(PINNED.claims);
  });

  it('runs steps in place as step after step into new states', () => {
    for (const kind of [INT_KIND.move, INT_KIND.escape, INT_KIND.divide]) {
      const grid = crowdedArena();
      const u = inputs(1).pass;
      const scratch = new IntPassScratch(WIDTH, HEIGHT);
      const inPlace: IntGrid = { ...grid, state: grid.state.slice() };
      let state = grid.state;
      beginIntClaimSteps(inPlace, scratch);
      for (let step = 0; step < 4; step++) {
        state = intClaimAndApply({ ...grid, state }, u, hunt(grid), kind, step);
        intClaimStep(inPlace, u, hunt(grid), kind, step, scratch);
        expect(intStateHash(inPlace.state)).toBe(intStateHash(state));
      }
      // The list of bacteria the steps kept is the state's.
      const listed = Array.from(
        scratch.occupied.subarray(0, scratch.occupiedCount)
      ).sort((a, b) => a - b);
      const occupied = [];
      for (let cell = 0; cell < WIDTH * HEIGHT; cell++) {
        if (state[cell * 4] !== 0) {
          occupied.push(cell);
        }
      }
      expect(listed).toEqual(occupied);
    }
  });

  it('crushes, fights and feeds as before', () => {
    const grid = crowdedArena();
    const { pass, combat } = inputs(1);
    const fought = intCombat(grid, {
      ...combat,
      seed: pass.seed,
      match,
      effects: pass.effects,
    });
    expect({
      crush: intStateHash(intCrush(grid)),
      combat: intStateHash(fought),
      feed: intStateHash(intFeed(grid, match.feed)),
      feedAfterCombat: intStateHash(
        intFeed({ ...grid, state: fought }, match.feed)
      ),
      feedCapped: intStateHash(intFeed(grid, 0x3000)),
    }).toEqual(PINNED.passes);
  });

  it('fights as before on grids one or two cells across', () => {
    const { pass, combat } = inputs(1);
    const hashes = [
      [1, 9],
      [9, 1],
      [2, 2],
      [2, 7],
    ].map(([width, height]) => {
      const full = crowdedArena();
      const state = new Uint16Array(width * height * 4);
      const mask = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const from = y * WIDTH + x;
          const to = y * width + x;
          // Every cell taken, so each one fights its neighbours.
          state.set(full.state.subarray(from * 4, from * 4 + 4), to * 4);
          state[to * 4] = 1 + ((x + 2 * y) % 4);
          mask[to] = full.mask[from] & ~WALL_BIT;
        }
      }
      const grid: IntGrid = { width, height, state, mask };
      return intStateHash(
        intCombat(grid, {
          ...combat,
          seed: pass.seed,
          match,
          effects: pass.effects,
        })
      );
    });
    expect(hashes).toEqual(PINNED.thinCombat);
  });

  it('plays ticks as before, pass by pass and on the bacteria alone', () => {
    const reference = () => {
      let grid = crowdedArena();
      const scratch = new IntPassScratch(WIDTH, HEIGHT);
      const hashes: number[] = [];
      for (let tick = 1; tick <= 12; tick++) {
        const state = intReferenceTick(grid, inputs(tick), scratch);
        grid = { ...grid, state };
        hashes.push(intStateHash(state));
      }
      return hashes;
    };
    const sparse = () => {
      const grid = crowdedArena();
      const ticks = new IntSparseTick(WIDTH, HEIGHT);
      const hashes: number[] = [];
      for (let tick = 1; tick <= 12; tick++) {
        ticks.run(grid, inputs(tick));
        hashes.push(intStateHash(grid.state));
      }
      return hashes;
    };
    expect(reference()).toEqual(PINNED.ticks);
    expect(sparse()).toEqual(PINNED.ticks);
  });

  it('hunts the same into a buffer of the tick before', () => {
    const grid = crowdedArena();
    const blocksX = Math.ceil(WIDTH / CELL_SIZE);
    const blocksY = Math.ceil(HEIGHT / CELL_SIZE);
    const used = new Int32Array(blocksX * blocksY * 8).fill(12345);
    // One colony alone, far from the others: most blocks pull nobody.
    const lonely: IntGrid = { ...grid, state: new Uint16Array(grid.state) };
    lonely.state.fill(0);
    lonely.state[(2 * WIDTH + 30) * 4] = 2;
    for (const arena of [grid, lonely]) {
      const counts = intInfluence(arena, CELL_SIZE);
      expect(intHunt(counts, blocksX, blocksY, used)).toEqual(
        intHunt(counts, blocksX, blocksY)
      );
    }
  });
});

/** The hashes before #3065, from the passes as first written. */
const PINNED = {
  claims: [
    [2843077619, 1714707291],
    [980428807, 2709595535],
    [3119893555, 2647256605],
  ],
  passes: {
    combat: 3473950903,
    crush: 2423852437,
    feed: 2336226921,
    feedAfterCombat: 1626358162,
    feedCapped: 1179054135,
  },
  thinCombat: [593413821, 1780570608, 2731327130, 2171089197],
  ticks: [
    2605390273, 18879247, 2848945546, 404760456, 2066393117, 3844949362,
    3490395657, 2636860827, 2012641909, 2814506934, 1951114748, 3004838780,
  ],
};
