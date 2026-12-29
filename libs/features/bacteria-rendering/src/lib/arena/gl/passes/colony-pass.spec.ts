import { fakeGl } from '../../../gl/testing/fake-gl';
import { uniformCalls } from '../../../gl/testing/uniforms';
import { LOOKS } from '../../lattice-cells';
import {
  type ColonyTint,
  TINT_MODES,
  WHOLE_COLONY,
} from '../../weapon-fx/colony-tint';
import { PassKit } from '../pass-kit';
import { passMargins, type PreparedColony } from './colony-cells-pass';
import { ColonyPass, packTints } from './colony-pass';
import { MAX_TINTS } from './colony-shader';

describe('packTints', () => {
  const ORANGE = [255, 140, 0, 255];
  const BLUE = [40, 120, 255, 255];

  function tint(
    mode: ColonyTint['mode'],
    enemies: boolean,
    radius = 18
  ): ColonyTint {
    return {
      mode,
      x: 10,
      y: 20,
      radius,
      strength: 0.5,
      ownerColor: ORANGE,
      enemies,
    };
  }

  it('packs the tints that shade a colony for the colony shader', () => {
    const circles = new Float32Array(MAX_TINTS * 4);
    const modes = new Float32Array(4);
    const tints = [tint('toxin', true), tint('shield', false, WHOLE_COLONY)];

    // The enemy sickens in the cloud.
    expect(packTints(tints, BLUE, circles, modes)).toBe(1);
    expect(Array.from(circles.slice(0, 4))).toEqual([10, 20, 18, 0.5]);
    expect(modes[0]).toBe(TINT_MODES.indexOf('toxin'));

    // The owner wears its shield.
    expect(packTints(tints, ORANGE, circles, modes)).toBe(1);
    expect(circles[2]).toBe(WHOLE_COLONY);
    expect(modes[0]).toBe(TINT_MODES.indexOf('shield'));
  });

  it('packs no more tints than the shader takes', () => {
    const circles = new Float32Array(MAX_TINTS * 4);
    const modes = new Float32Array(4);
    const tints = Array.from({ length: MAX_TINTS + 3 }, () =>
      tint('cryo', true)
    );

    expect(packTints(tints, BLUE, circles, modes)).toBe(MAX_TINTS);
  });
});

describe('ColonyPass', () => {
  const ARENA = { width: 32, height: 16 };
  const VIEW = { x: 0, y: 0, ...ARENA };

  function colony(boostTarget: { x: number; y: number } | null) {
    return {
      place: 0,
      layer: { look: 'neon', color: [255, 0, 51, 127.5], boostTarget },
      bounds: { minX: 4, minY: 4, maxX: 10, maxY: 8 },
      margin: passMargins(0),
      targets: {
        cells: { texture: {}, framebuffer: {} },
        density: { texture: {}, framebuffer: {} },
      },
    } as unknown as PreparedColony;
  }

  function draw(
    prepared: PreparedColony,
    view = VIEW,
    tints: ColonyTint[] = []
  ) {
    const fake = fakeGl();
    new ColonyPass(new PassKit(fake.gl, ARENA), 1).draw(prepared, {
      viewport: { view, width: 64, height: 32 },
      timeSec: 3,
      tints,
    });
    return fake;
  }

  it('draws the colony in its colour, at the pixels of the target', () => {
    const fake = draw(colony(null));

    expect(fake.callsOf('drawArrays')).toBe(1);
    expect(uniformCalls(fake, 'uniform3f', 'uColor')).toEqual([[1, 0, 0.2]]);
    expect(uniformCalls(fake, 'uniform1f', 'uAlpha')).toEqual([[0.5]]);
    expect(uniformCalls(fake, 'uniform1f', 'uPixel')).toEqual([[0.5]]);
  });

  it('draws the look it wears from its density and its raw cells', () => {
    const prepared = colony(null);

    const fake = draw(prepared);

    expect(uniformCalls(fake, 'uniform1i', 'uLook')).toEqual([
      [LOOKS.neon.glIndex],
    ]);
    expect(uniformCalls(fake, 'uniform1i', 'uDensity')).toEqual([[0]]);
    expect(uniformCalls(fake, 'uniform1i', 'uCells')).toEqual([[1]]);
    const [density, cells] = fake.calls.get('bindTexture') ?? [];
    expect(density[1]).toBe(prepared.targets.density.texture);
    expect(cells[1]).toBe(prepared.targets.cells.texture);
  });

  it("hands the shader the weapons' tints only while one shades the colony", () => {
    const shield: ColonyTint = {
      mode: 'shield',
      x: 5,
      y: 6,
      radius: 7,
      strength: 0.5,
      ownerColor: [255, 0, 51, 255],
      enemies: false,
    };

    const plain = draw(colony(null));
    const tinted = draw(colony(null), VIEW, [shield]);

    expect(uniformCalls(plain, 'uniform1i', 'uTintCount')).toEqual([[0]]);
    expect(uniformCalls(plain, 'uniform4fv', 'uTints[0]')).toEqual([]);
    expect(uniformCalls(tinted, 'uniform1i', 'uTintCount')).toEqual([[1]]);
    const [[circles]] = uniformCalls(tinted, 'uniform4fv', 'uTints[0]');
    expect(Array.from((circles as Float32Array).slice(0, 4))).toEqual([
      5, 6, 7, 0.5,
    ]);
    expect(uniformCalls(tinted, 'uniform4fv', 'uTintModes')).toHaveLength(1);
  });

  it('lets a boosted colony shimmer towards its crosshair, no other', () => {
    const calm = draw(colony(null));
    const boosted = draw(colony({ x: 20, y: 6 }));

    expect(uniformCalls(calm, 'uniform1f', 'uShimmer')).toEqual([[-1]]);
    expect(uniformCalls(boosted, 'uniform1f', 'uShimmer')).toEqual([[3]]);
    expect(uniformCalls(boosted, 'uniform2f', 'uBoostTarget')).toEqual([
      [20, 6],
    ]);
  });

  it('draws nothing out of view', () => {
    const fake = draw(colony(null), { x: 24, y: 12, width: 8, height: 4 });

    expect(fake.callsOf('drawArrays')).toBe(0);
  });
});
