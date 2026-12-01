import {
  MatchEngine,
  MatchPlan,
  NEUTRAL_LOOK,
  planMatch,
} from '@wolsok/feat-shared-bacteria-engine';
import { arenaContent, SeatColors } from './arena-content';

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
  return arenaContent({
    players: engine.players,
    crosshairAt: (player) =>
      engine.crosshairAt(player, 1, PLAN.width, PLAN.height),
    simulation: engine.simulation,
    walls: [],
    balance: engine.balance,
    looks: engine.players.map(() => NEUTRAL_LOOK),
    reducedMotion: false,
    weaponFires: [],
    seatColors: new SeatColors(),
  });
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

  it("hands the painter the simulation's block counts, for the fronts", () => {
    const content = contentOf(engine);

    expect(content.blockCounts).toEqual(engine.simulation.blockCounts());
  });

  it('counts each colony in the order of the colonies it paints', () => {
    const content = contentOf(engine);
    const counts = content.blockCounts?.counts ?? [];

    // The fronts take a colony's colour by its index in the counts.
    expect(counts.length).toBe(content.colonies.length);
    content.colonies.forEach((colony, index) => {
      const cells = colony.kind === 'cells' ? colony.cells.length : -1;
      const counted = counts[index].reduce((sum, n) => sum + n, 0);
      expect(counted).toBe(cells);
    });
  });
});
