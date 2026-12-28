import { fakeGl, glConstant } from '../../../gl/testing/fake-gl';
import { uniformCalls } from '../../../gl/testing/uniforms';
import { DishAmbience } from '../../ambience';
import { PassKit } from '../pass-kit';
import { ShownAmbience } from '../shown-ambience';
import { BlitPass } from './blit-pass';
import { ShapePass } from './shape-pass';

const ARENA = { width: 32, height: 16 };
/** Just big enough for one bubble, which starts out in the view. */
const DISH = { width: 60, height: 24 };
const VIEW = { x: 4, y: 2, width: 8, height: 4 };
const CANVAS = { view: VIEW, width: 64, height: 32 };

/** Copies a frame with that ambience, and gives the context it went to. */
function blitWith(ambience: ShownAmbience) {
  const fake = fakeGl();
  const kit = new PassKit(fake.gl, ARENA);
  new BlitPass(kit, new ShapePass(kit)).draw({}, CANVAS, ambience);
  return fake;
}

function ambienceOf(reducedMotion: boolean): ShownAmbience {
  const shown = new ShownAmbience();
  const dish = new DishAmbience(DISH.width, DISH.height, () => 0.2);
  shown.update(dish, reducedMotion, VIEW, [255, 255, 255]);
  return shown;
}

describe('BlitPass', () => {
  it('only copies the frame without an ambience', () => {
    const fake = blitWith(new ShownAmbience());

    expect(uniformCalls(fake, 'uniform1i', 'uDepth')).toEqual([[0]]);
    expect(uniformCalls(fake, 'uniform1i', 'uWispCount')).toEqual([[0]]);
    expect(fake.callsOf('drawArrays')).toBe(1);
  });

  it("lays the dish's depth and mist over it, in the canvas's view", () => {
    const fake = blitWith(ambienceOf(false));

    expect(uniformCalls(fake, 'uniform1i', 'uDepth')).toEqual([[1]]);
    expect(uniformCalls(fake, 'uniform4fv', 'uWisps[0]')).toHaveLength(1);
    // For the copy, then for the bubbles.
    expect(uniformCalls(fake, 'uniform4f', 'uView')).toEqual([
      [4, 2, 8, 4],
      [4, 2, 8, 4],
    ]);
    expect(uniformCalls(fake, 'uniform2f', 'uCanvas')).toEqual([[64, 32]]);
  });

  it('blends the bubbles over the copy while the ambience moves', () => {
    const still = blitWith(ambienceOf(true));
    const moving = blitWith(ambienceOf(false));

    expect(still.callsOf('drawArraysInstanced')).toBe(0);
    expect(still.callsOf('enable', glConstant('BLEND'))).toBe(0);
    expect(moving.callsOf('drawArraysInstanced')).toBe(1);
    expect(moving.callsOf('enable', glConstant('BLEND'))).toBe(1);
  });

  it('leaves the mist out for less motion, and keeps the depth', () => {
    const fake = blitWith(ambienceOf(true));

    expect(uniformCalls(fake, 'uniform1i', 'uDepth')).toEqual([[1]]);
    expect(uniformCalls(fake, 'uniform1i', 'uWispCount')).toEqual([[0]]);
    expect(uniformCalls(fake, 'uniform4fv', 'uWisps[0]')).toEqual([]);
  });
});
