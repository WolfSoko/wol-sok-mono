import { createPlayer } from '../../match/player.model';
import { gameBalance, PLAIN_TRAITS } from '../game-balance';
import {
  attackOf,
  colonyIntent,
  divideChanceOf,
  maxSteps,
  paceSteps,
} from './colony-rules';

describe('the colony rules', () => {
  it('lets a boost press harder', () => {
    expect(attackOf(gameBalance, PLAIN_TRAITS, false)).toBe(
      PLAIN_TRAITS.attackFactor
    );
    expect(attackOf(gameBalance, PLAIN_TRAITS, true)).toBe(
      PLAIN_TRAITS.attackFactor * gameBalance.boostAttackFactor
    );
  });

  it('scales the chance to divide with the frame', () => {
    expect(divideChanceOf(gameBalance, PLAIN_TRAITS, 0.5)).toBeCloseTo(
      gameBalance.divideChancePerSec * PLAIN_TRAITS.divideFactor * 0.5
    );
  });

  it('heads nowhere without a crosshair', () => {
    expect(colonyIntent(null, gameBalance, 0.1)).toBeNull();
    expect(
      colonyIntent(createPlayer({ x: NaN, y: 1 }), gameBalance, 0.1)
    ).toBeNull();
  });

  it('travels at least a cell, and carries the flagella’s part on', () => {
    const player = createPlayer({ x: 1, y: 1, maxSpeed: 10 });
    const intent = colonyIntent(player, gameBalance, 0.01, {
      ...PLAIN_TRAITS,
      speedFactor: 1.5,
    });
    const paces = [0];

    expect(intent?.steps).toBe(1);
    expect(paceSteps(intent!, paces, 0)).toBe(1);
    expect(paces[0]).toBeCloseTo(0.05);
    expect(maxSteps(player, gameBalance, 0.01)).toBeGreaterThanOrEqual(1);
  });
});
