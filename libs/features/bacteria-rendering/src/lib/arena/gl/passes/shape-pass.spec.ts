import { fakeGl, glConstant } from '../../../gl/testing/fake-gl';
import { uniformCalls } from '../../../gl/testing/uniforms';
import { arenaTheme } from '../../arena-theme';
import { MarkLayer } from '../../marks';
import { PassKit } from '../pass-kit';
import { pushWalls, ShapeBatch } from '../shape-batch';
import { ShapePass } from './shape-pass';

const ARENA = { width: 32, height: 16 };
const VIEW = { x: 4, y: 2, width: 8, height: 4 };

function shapePass() {
  const fake = fakeGl();
  return { fake, pass: new ShapePass(new PassKit(fake.gl, ARENA)) };
}

function marks(): MarkLayer {
  const layer = new MarkLayer();
  layer.add('glow', 5, 5, 2, [255, 0, 0], 1);
  return layer;
}

describe('ShapePass', () => {
  it('draws a batch in one instanced call, in the view it is handed', () => {
    const { fake, pass } = shapePass();
    const batch = new ShapeBatch();
    pushWalls(batch, arenaTheme('petri-dish'), [
      { x: 1, y: 1, width: 2, height: 2 },
      { x: 5, y: 5, width: 2, height: 2 },
    ]);

    pass.draw(batch, VIEW);

    expect(fake.calls.get('drawArraysInstanced')).toEqual([
      [glConstant('TRIANGLE_STRIP'), 0, 4, batch.count],
    ]);
    expect(uniformCalls(fake, 'uniform4f', 'uView')).toEqual([[4, 2, 8, 4]]);
  });

  it('draws nothing for an empty batch or layer', () => {
    const { fake, pass } = shapePass();

    pass.draw(new ShapeBatch(), VIEW);
    pass.drawMarks(new MarkLayer(), VIEW);
    pass.drawLight(new MarkLayer(), VIEW);

    expect(fake.callsOf('drawArraysInstanced')).toBe(0);
    expect(fake.callsOf('blendFuncSeparate')).toBe(0);
  });

  it('leaves the blending alone for marks', () => {
    const { fake, pass } = shapePass();

    pass.drawMarks(marks(), VIEW);

    expect(fake.callsOf('drawArraysInstanced')).toBe(1);
    expect(fake.callsOf('blendFuncSeparate')).toBe(0);
  });

  it('adds light over the frame and puts the alpha blending back', () => {
    const { fake, pass } = shapePass();

    pass.drawLight(marks(), VIEW);

    const [SRC_ALPHA, ONE, ZERO, ONE_MINUS_SRC_ALPHA] = [
      'SRC_ALPHA',
      'ONE',
      'ZERO',
      'ONE_MINUS_SRC_ALPHA',
    ].map(glConstant);
    expect(fake.callsOf('drawArraysInstanced')).toBe(1);
    expect(fake.calls.get('blendFuncSeparate')).toEqual([
      [SRC_ALPHA, ONE, ZERO, ONE],
      [SRC_ALPHA, ONE_MINUS_SRC_ALPHA, ONE, ONE_MINUS_SRC_ALPHA],
    ]);
  });
});
