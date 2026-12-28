import type { Zone } from '@wolsok/feat-shared-bacteria-engine';
import { fakeGl, glConstant } from '../../../gl/testing/fake-gl';
import { uniformCalls } from '../../../gl/testing/uniforms';
import { arenaTheme } from '../../arena-theme';
import { PassKit } from '../pass-kit';
import { FloorPass } from './floor-pass';

const ARENA = { width: 32, height: 16 };
const VIEW = { x: 0, y: 0, ...ARENA };
const TEXTURE_2D = glConstant('TEXTURE_2D');
const ZONES: Zone[] = [{ kind: 'ice', x: 8, y: 4, width: 8, height: 8 }];

function floorPass() {
  const fake = fakeGl();
  return { fake, pass: new FloorPass(new PassKit(fake.gl, ARENA), 2, 1) };
}

describe('FloorPass', () => {
  it('reads the last frame on a unit of its own and lets go of it', () => {
    const { fake, pass } = floorPass();
    const previous = {};

    pass.draw({ view: VIEW, previous, alpha: 0.7 });

    expect(uniformCalls(fake, 'uniform1i', 'uPrevious')).toEqual([[2]]);
    expect(uniformCalls(fake, 'uniform1f', 'uAlpha')).toEqual([[0.7]]);
    const binds = fake.calls.get('bindTexture') ?? [];
    expect(binds.at(-2)?.[1]).toBe(previous);
    expect(binds.at(-1)).toEqual([TEXTURE_2D, null]);
    expect(fake.calls.get('activeTexture')?.at(-1)).toEqual([
      glConstant('TEXTURE0') + 2,
    ]);
  });

  it("points the zones' sampler at the floor's unit without zones, at its own with them", () => {
    const { fake, pass } = floorPass();

    pass.setZones([]);
    pass.draw({ view: VIEW, previous: {}, alpha: 1 });
    pass.setZones(ZONES);
    pass.draw({ view: VIEW, previous: {}, alpha: 1 });

    expect(uniformCalls(fake, 'uniform1i', 'uHasZones')).toEqual([[0], [1]]);
    expect(uniformCalls(fake, 'uniform1i', 'uZones')).toEqual([[0], [1]]);
  });

  it("frees the last level's zones", () => {
    const { fake, pass } = floorPass();

    pass.setZones(ZONES);
    expect(fake.callsOf('deleteTexture')).toBe(0);
    pass.setZones([]);
    pass.setZones([]);

    expect(fake.callsOf('deleteTexture')).toBe(1);
  });

  it('uploads the zones premultiplied and the floor as it is', () => {
    const { fake, pass } = floorPass();
    const PREMULTIPLY = glConstant('UNPACK_PREMULTIPLY_ALPHA_WEBGL');

    pass.setTheme(arenaTheme('petri-dish'));

    const [upload] = fake.calls.get('texSubImage2D') ?? [];
    expect(upload.slice(4, 6)).toEqual([32, 16]);
    expect(fake.callsOf('pixelStorei')).toBe(0);

    pass.setZones(ZONES);

    expect(fake.calls.get('pixelStorei')).toEqual([
      [PREMULTIPLY, true],
      [PREMULTIPLY, false],
    ]);
    expect(fake.callsOf('texSubImage2D')).toBe(2);
  });
});
