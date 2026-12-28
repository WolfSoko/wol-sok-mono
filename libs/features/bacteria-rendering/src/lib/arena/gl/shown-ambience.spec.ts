import { DishAmbience } from '../ambience';
import { ShownAmbience } from './shown-ambience';

const VIEW = { x: 0, y: 0, width: 32, height: 16 };

describe('ShownAmbience', () => {
  const dish = new DishAmbience(VIEW.width, VIEW.height, () => 0.5);

  it('packs the wisps in view and the colour of the mist', () => {
    const shown = new ShownAmbience();

    shown.update(dish, false, VIEW, [255, 0, 51]);

    expect(shown.moves).toBe(true);
    expect(shown.wispCount).toBeGreaterThan(0);
    expect(Array.from(shown.wisps.slice(0, 2))).toEqual([16, 8]);
    expect(shown.mist[0]).toBe(1);
    expect(shown.mist[2]).toBeCloseTo(0.2);
  });

  it('keeps only the depth for a player who asked for less motion', () => {
    const shown = new ShownAmbience();
    shown.update(dish, false, VIEW, [255, 255, 255]);

    shown.update(dish, true, VIEW, [255, 255, 255]);

    expect(shown.dish).toBe(dish);
    expect(shown.moves).toBe(false);
    expect(shown.wispCount).toBe(0);
  });

  it('shows nothing once the ambience is off', () => {
    const shown = new ShownAmbience();
    shown.update(dish, false, VIEW, [255, 255, 255]);

    shown.update(null, false, VIEW, [255, 255, 255]);

    expect([shown.dish, shown.moves, shown.wispCount]).toEqual([
      null,
      false,
      0,
    ]);
  });
});
