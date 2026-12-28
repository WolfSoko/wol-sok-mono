import type { CellBounds } from '@wolsok/feat-shared-bacteria-engine';
import { fakeGl, glConstant } from '../../../gl/testing/fake-gl';
import { uniformCalls } from '../../../gl/testing/uniforms';
import type { PaintedColony } from '../../arena-painter';
import { PassKit } from '../pass-kit';
import { GlowPass } from './glow-pass';

const ARENA = { width: 32, height: 16 };
const VIEWPORT = { view: { x: 0, y: 0, ...ARENA }, width: 64, height: 32 };

/** A colony drawn out of the GPU simulation's state. */
function gpuColony(owner: number, bounds: CellBounds | null): PaintedColony {
  return {
    kind: 'state',
    look: 'slime',
    color: [10 * owner, 0, 0, 255],
    boostTarget: null,
    state: {},
    effects: {},
    owner,
    bounds,
  } as unknown as PaintedColony;
}

function glowOf(colonies: PaintedColony[]) {
  const fake = fakeGl();
  new GlowPass(new PassKit(fake.gl, ARENA)).draw(colonies, VIEWPORT, 1);
  return fake;
}

describe('GlowPass', () => {
  it('draws one box around all colonies, each in its own colour', () => {
    const fake = glowOf([
      gpuColony(1, { minX: 8, minY: 6, maxX: 9, maxY: 7 }),
      gpuColony(3, { minX: 20, minY: 8, maxX: 23, maxY: 9 }),
    ]);

    expect(fake.callsOf('drawArrays')).toBe(1);
    // Cells 8 to 23 and 6 to 9, 4 out: 4 to 28 and 2 to 14.
    expect(uniformCalls(fake, 'uniform4f', 'uBox')).toEqual([
      [-0.75, -0.75, 0.75, 0.75],
    ]);
    const [[colors]] = uniformCalls(fake, 'uniform3fv', 'uColors[0]');
    expect(Array.from((colors as Float32Array).slice(0, 9))).toEqual([
      10, 0, 0, 0, 0, 0, 30, 0, 0,
    ]);
  });

  it('adds light to light and puts the alpha blending back', () => {
    const fake = glowOf([gpuColony(1, { minX: 8, minY: 6, maxX: 9, maxY: 7 })]);

    const blend = (...names: string[]) => names.map(glConstant);
    expect(fake.calls.get('blendFuncSeparate')).toEqual([
      blend('ONE', 'ONE', 'ZERO', 'ONE'),
      blend('SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA', 'ONE', 'ONE_MINUS_SRC_ALPHA'),
    ]);
  });

  it('draws nothing without a living colony of the GPU simulation', () => {
    const cpu = { kind: 'cells' } as unknown as PaintedColony;

    const fake = glowOf([cpu, gpuColony(1, null)]);

    expect(fake.callsOf('drawArrays')).toBe(0);
  });
});
