import {
  MatchEngine,
  MatchPlan,
  NEUTRAL_LOOK,
  planMatch,
} from '@wolsok/feat-shared-bacteria-engine';
import { arenaContent, type ArenaSource, SeatColors } from './arena-content';
import { PacedBlockSource } from './paced-block-source';

const PLAN: MatchPlan = {
  levelId: 'petri-dish',
  mode: 'vs-computer',
  difficulty: 'normal',
  colors: ['orange', 'blue'],
  headStart: 0,
  width: 320,
  height: 140,
  seed: 1234,
};

function contentOf(engine: MatchEngine) {
  return arenaContent(sourceOf(engine));
}

function sourceOf(engine: MatchEngine): ArenaSource {
  return {
    players: engine.players,
    crosshairAt: (player) =>
      engine.crosshairAt(player, 1, PLAN.width, PLAN.height),
    simulation: engine.simulation,
    blockReads: new PacedBlockSource(engine.simulation),
    walls: [],
    balance: engine.balance,
    looks: engine.players.map(() => NEUTRAL_LOOK),
    reducedMotion: false,
    weaponFires: [],
    seatColors: new SeatColors(),
  };
}

describe('arenaContent', () => {
  let engine: MatchEngine;

  beforeEach(() => {
    const { spawns, options } = planMatch(PLAN);
    engine = new MatchEngine(spawns, options);
    for (let tick = 0; tick < 10; tick++) {
      engine.tick(PLAN.width, PLAN.height);
    }
  });

  afterEach(() => engine.simulation.dispose());

  it('hands the fronts the paced reads of the block counts it was given', () => {
    const blockReads = new PacedBlockSource(engine.simulation);
    const content = arenaContent({ ...sourceOf(engine), blockReads });

    expect(content.blockSource).toBe(blockReads);
  });

  it('hands on the look of the fronts', () => {
    const content = arenaContent({
      players: engine.players,
      crosshairAt: () => ({ x: 0, y: 0 }),
      simulation: engine.simulation,
      blockReads: new PacedBlockSource(engine.simulation),
      walls: [],
      balance: engine.balance,
      looks: engine.players.map(() => NEUTRAL_LOOK),
      reducedMotion: false,
      weaponFires: [],
      seatColors: new SeatColors(),
      frontLook: 'sharp',
    });
    expect(content.frontLook).toBe('sharp');
  });

  it('counts each colony in the order of the colonies it paints', () => {
    const content = contentOf(engine);
    const counts = content.blockSource?.blockCounts()?.counts ?? [];

    // The fronts take a colony's colour by its index in the counts.
    expect(counts.length).toBe(content.colonies.length);
    content.colonies.forEach((colony, index) => {
      const cells = colony.kind === 'cells' ? colony.cells.length : -1;
      const counted = counts[index].reduce((sum, n) => sum + n, 0);
      expect(counted).toBe(cells);
    });
  });
});
