import { fakeGl, glConstant } from '../../gl/testing/fake-gl';
import type { Program } from '../../gl/gl-utils';
import { PassKit } from './pass-kit';

const ARENA = { width: 32, height: 16 };

/** A program whose uniforms are named, so a spec can tell which was set. */
const PROGRAM = {
  program: {},
  uniforms: { uBox: 'uBox', uView: 'uView', uArena: 'uArena' },
} as unknown as Program;

describe('PassKit', () => {
  it('hands a box pass its box in clip space', () => {
    const fake = fakeGl();
    const view = { x: 0, y: 0, ...ARENA };

    new PassKit(fake.gl, ARENA).useBox(
      PROGRAM,
      { left: 0, bottom: 8, right: 32, top: 32 },
      { view, width: 64, height: 32 }
    );

    expect(fake.calls.get('uniform4f')).toEqual([['uBox', -1, -0.5, 0, 1]]);
    expect(fake.callsOf('scissor')).toBe(0);
  });

  it('hands a pass the view and the size of the arena', () => {
    const fake = fakeGl();

    new PassKit(fake.gl, ARENA).setArena(PROGRAM, {
      x: 4,
      y: 2,
      width: 8,
      height: 4,
    });

    expect(fake.calls.get('uniform4f')).toEqual([['uView', 4, 2, 8, 4]]);
    expect(fake.calls.get('uniform2f')).toEqual([['uArena', 32, 16]]);
  });

  it('blends by alpha and keeps the target opaque', () => {
    const fake = fakeGl();

    new PassKit(fake.gl, ARENA).useAlphaBlend();

    expect(fake.calls.get('blendFuncSeparate')).toEqual([
      ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA', 'ONE', 'ONE_MINUS_SRC_ALPHA'].map(
        glConstant
      ),
    ]);
  });
});
