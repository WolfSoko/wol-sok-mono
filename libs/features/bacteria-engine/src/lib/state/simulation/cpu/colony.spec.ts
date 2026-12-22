import { gameBalance, PLAIN_TRAITS } from '../game-balance';
import { colonyOf } from '../../../../testing/cpu-colonies';
import { addEvents, noEvents, spawnColony, sumEnergy } from './colony';

describe('spawnColony', () => {
  it('spawns a blob at full energy with nothing captured, lost or eaten', () => {
    const colony = spawnColony(
      { playerId: 3, color: [1, 2, 3, 255], x: 10, y: 10, radius: 2 },
      gameBalance.maxEnergy
    );

    expect(colony.cells.length).toBeGreaterThan(1);
    expect(colony.totalEnergy).toBe(
      colony.cells.length * gameBalance.maxEnergy
    );
    expect(colony).toMatchObject({
      playerId: 3,
      captured: 0,
      lost: 0,
      pellets: 0,
      traits: PLAIN_TRAITS,
    });
  });
});

describe('sumEnergy', () => {
  it('sets the total to the sum of its bacteria', () => {
    const colony = colonyOf(0, [[5, 5]], 0.5);
    colony.cells.push(6, 5, 0.25);

    sumEnergy(colony);

    expect(colony.totalEnergy).toBeCloseTo(0.75);
  });
});

describe('the events of a step', () => {
  it('adds two steps up, field by field', () => {
    const a = { ...noEvents(), captures: 2, crushed: 1 };
    const b = { ...noEvents(), captures: 3, gatesClosed: 1 };

    expect(addEvents(a, b)).toEqual({
      captures: 5,
      pelletsEaten: 0,
      crushed: 1,
      gatesClosed: 1,
      gatesWarned: 0,
    });
  });
});
