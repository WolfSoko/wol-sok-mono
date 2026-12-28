import { fakeGl, glConstant } from '../../../gl/testing/fake-gl';
import { uniformCalls } from '../../../gl/testing/uniforms';
import { arenaTheme } from '../../arena-theme';
import { PassKit } from '../pass-kit';
import { ShapePass } from './shape-pass';
import { WallsPass } from './walls-pass';

const ARENA = { width: 32, height: 16 };
const VIEW = { x: 4, y: 2, width: 8, height: 4 };
const THEME = arenaTheme('petri-dish');
const WALLS = [{ x: 1, y: 1, width: 2, height: 2 }];

function wallsPass() {
  const fake = fakeGl();
  const kit = new PassKit(fake.gl, ARENA);
  return { fake, pass: new WallsPass(kit, new ShapePass(kit), 2) };
}

describe('WallsPass', () => {
  it('lays the walls once per level and look', () => {
    const { fake, pass } = wallsPass();

    pass.lay(WALLS, THEME);
    pass.lay(WALLS, THEME);
    expect(fake.callsOf('drawArraysInstanced')).toBe(1);

    pass.lay(WALLS, arenaTheme('leviathan'));
    pass.lay([...WALLS], arenaTheme('leviathan'));
    expect(fake.callsOf('drawArraysInstanced')).toBe(3);
    expect(fake.callsOf('createFramebuffer')).toBe(1);
  });

  it('lays all of the arena, its first row at the top of the layer', () => {
    const { fake, pass } = wallsPass();

    pass.lay(WALLS, THEME);

    expect(fake.calls.get('bindFramebuffer')?.at(-1)?.[1]).not.toBeNull();
    expect(fake.calls.get('viewport')).toEqual([[0, 0, 64, 32]]);
    expect(uniformCalls(fake, 'uniform4f', 'uView')).toEqual([
      [0, 16, 32, -16],
    ]);
  });

  it('draws the layer in the view it is handed', () => {
    const { fake, pass } = wallsPass();
    pass.lay(WALLS, THEME);

    pass.draw(VIEW);

    expect(fake.callsOf('drawArrays')).toBe(1);
    expect(uniformCalls(fake, 'uniform4f', 'uView').at(-1)).toEqual([
      4, 2, 8, 4,
    ]);
  });

  it('blends the premultiplied layer as it is and puts the alpha blending back', () => {
    const { fake, pass } = wallsPass();
    pass.lay(WALLS, THEME);
    const blendings = fake.callsOf('blendFuncSeparate');

    pass.draw(VIEW);

    expect(fake.calls.get('blendFunc')).toEqual([
      [glConstant('ONE'), glConstant('ONE_MINUS_SRC_ALPHA')],
    ]);
    expect(fake.callsOf('blendFuncSeparate')).toBe(blendings + 1);
    expect(fake.calls.get('blendFuncSeparate')?.at(-1)).toEqual(
      ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA', 'ONE', 'ONE_MINUS_SRC_ALPHA'].map(
        glConstant
      )
    );
  });

  it('draws nothing on a level without walls, one after walls included', () => {
    const { fake, pass } = wallsPass();

    pass.lay([], THEME);
    pass.draw(VIEW);
    pass.lay(WALLS, THEME);
    pass.lay([], THEME);
    pass.draw(VIEW);

    expect(fake.callsOf('drawArrays')).toBe(0);
  });
});
