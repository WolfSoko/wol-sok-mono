import {
  type CellBounds,
  Cells,
  gameBalance,
} from '@wolsok/feat-shared-bacteria-engine';
import { fakeGl, glConstant } from '../../../gl/testing/fake-gl';
import type { PaintedColony } from '../../arena-painter';
import { uniformCalls } from '../../../gl/testing/uniforms';
import { PassKit } from '../pass-kit';
import { ColonyCellsPass, encodeCells, passMargins } from './colony-cells-pass';

describe('encodeCells', () => {
  const width = 8;
  const height = 4;
  const whole = [0, 0, width, height] as const;

  it('packs density and overcharge per cell', () => {
    const out = new Uint8Array(width * height * 2);

    encodeCells(
      out,
      width,
      Cells.of([
        { x: 1, y: 1, energy: gameBalance.maxEnergy },
        { x: 5, y: 2, energy: gameBalance.superChargedMaxEnergy },
        { x: 3, y: 3, energy: 0 },
      ]),
      gameBalance,
      whole
    );

    // Full strength, not overcharged.
    expect([out[(1 * width + 1) * 2], out[(1 * width + 1) * 2 + 1]]).toEqual([
      255, 0,
    ]);
    // Supercharged: full strength and full heat.
    expect([out[(2 * width + 5) * 2], out[(2 * width + 5) * 2 + 1]]).toEqual([
      255, 255,
    ]);
    // Out of energy - still a bacterium, at the lowest density.
    expect(out[(3 * width + 3) * 2]).toBe(Math.round(255 * 0.55));
    // Empty cells stay 0.
    expect(out[0]).toBe(0);
  });

  it('clears the last frame inside the box and leaves the rest alone', () => {
    const out = new Uint8Array(width * height * 2).fill(9);

    encodeCells(
      out,
      width,
      Cells.of([
        { x: 2, y: 1, energy: gameBalance.maxEnergy },
        { x: 6, y: 1, energy: gameBalance.maxEnergy },
      ]),
      gameBalance,
      [1, 1, 4, 3]
    );

    const byteAt = (x: number, y: number) => out[(y * width + x) * 2];
    expect(byteAt(2, 1)).toBe(255);
    expect([byteAt(1, 1), byteAt(3, 2)]).toEqual([0, 0]);
    // Outside the box: neither cleared nor packed.
    expect([byteAt(6, 1), byteAt(0, 0), byteAt(4, 1)]).toEqual([9, 9, 9]);
  });
});

describe('passMargins', () => {
  // The colony pass reads the vertical blur one cell further out than its
  // box, the vertical blur the horizontal one two rows, the horizontal blur
  // the cells two columns: each pass has to cover what the next one reads,
  // or the next one picks up the other colony's stale density.
  it.each([0, 3, 5, 10])(
    'lets every pass cover what the next one reads, at a reach of %i',
    (reach) => {
      const margin = passMargins(reach);

      expect(margin.verticalBlur).toBeGreaterThanOrEqual(margin.colony + 1);
      expect(margin.horizontalBlur).toBeGreaterThanOrEqual(
        margin.verticalBlur + 2
      );
      expect(margin.cells).toBeGreaterThanOrEqual(margin.horizontalBlur + 2);
    }
  );

  it('moves the whole chain out by the reach', () => {
    const near = passMargins(0);
    const far = passMargins(5);

    expect(far.colony).toBe(near.colony + 5);
    expect(far.cells).toBe(near.cells + 5);
  });
});

describe('ColonyCellsPass', () => {
  const ARENA = { width: 32, height: 16 };
  const VIEW = { x: 0, y: 0, ...ARENA };
  const BOUNDS: CellBounds = { minX: 12, minY: 6, maxX: 15, maxY: 8 };

  function cellsPass() {
    const fake = fakeGl();
    const pass = new ColonyCellsPass(new PassKit(fake.gl, ARENA), 1);
    const prepare = (colonies: PaintedColony[], view = VIEW) =>
      pass.prepare({ colonies, view, balance: gameBalance });
    return { fake, prepare };
  }

  function gpuColony(
    look: PaintedColony['look'],
    bounds: CellBounds | null = BOUNDS
  ): PaintedColony {
    return {
      kind: 'state',
      look,
      state: {},
      owner: 2,
      bounds,
    } as unknown as PaintedColony;
  }

  it('draws the cells of a GPU colony and blurs them both ways, scissored', () => {
    const { fake, prepare } = cellsPass();

    const [{ targets }] = prepare([gpuColony('slime')]);

    expect(fake.callsOf('drawArrays')).toBe(3);
    expect(uniformCalls(fake, 'uniform1ui', 'uOwner')).toEqual([[2]]);
    expect(fake.calls.get('viewport')).toEqual([[0, 0, 32, 16]]);
    expect(fake.callsOf('disable', glConstant('BLEND'))).toBe(1);
    // Across from the cells into a target between, then down into the density.
    expect(uniformCalls(fake, 'uniform2i', 'uStep')).toEqual([
      [1, 0],
      [0, 1],
    ]);
    const [cells, across, down] = (
      fake.calls.get('bindFramebuffer') ?? []
    ).slice(-3);
    expect(cells[1]).toBe(targets.cells.framebuffer);
    expect(down[1]).toBe(targets.density.framebuffer);
    const between = fake.calls
      .get('framebufferTexture2D')
      ?.map(([, , , texture]) => texture)[0];
    expect(across[1]).not.toBe(down[1]);
    const sources = (fake.calls.get('bindTexture') ?? []).slice(-2);
    expect(sources[0][1]).toBe(targets.cells.texture);
    expect(sources[1][1]).toBe(between);
    // The cells 8 out, then the blur 6 and 4 out.
    expect(fake.calls.get('scissor')).toEqual([
      [4, 0, 20, 16],
      [6, 0, 16, 15],
      [8, 2, 12, 11],
    ]);
    const SCISSOR_TEST = glConstant('SCISSOR_TEST');
    expect(fake.callsOf('enable', SCISSOR_TEST)).toBe(1);
    expect(fake.callsOf('disable', SCISSOR_TEST)).toBe(1);
  });

  it('blurs nothing for the pixels, which are drawn from the raw cells', () => {
    const { fake, prepare } = cellsPass();

    prepare([gpuColony('pixels')]);

    expect(fake.callsOf('drawArrays')).toBe(1);
  });

  it('uploads only the box around a CPU colony', () => {
    const { fake, prepare } = cellsPass();
    const cells = Cells.of([{ x: 16, y: 8, energy: 1 }]);

    prepare([
      { kind: 'cells', look: 'pixels', cells } as unknown as PaintedColony,
    ]);

    const [upload] = fake.calls.get('texSubImage2D') ?? [];
    expect(upload.slice(2, 6)).toEqual([8, 0, 17, 16]);
    // From the box's corner on, two bytes a cell.
    expect(upload[9]).toBe(8 * 2);
    // The rows of the arena only for this upload.
    const ROW_LENGTH = glConstant('UNPACK_ROW_LENGTH');
    expect(fake.calls.get('pixelStorei')).toEqual([
      [ROW_LENGTH, 32],
      [ROW_LENGTH, 0],
    ]);
    expect(fake.callsOf('drawArrays')).toBe(0);
  });

  it('leaves out a colony that is gone or out of view, and keeps the places', () => {
    const { prepare } = cellsPass();
    const left = { minX: 0, minY: 0, maxX: 1, maxY: 1 };

    const prepared = prepare(
      [gpuColony('slime', null), gpuColony('slime', left), gpuColony('slime')],
      { x: 10, y: 0, width: 16, height: 8 }
    );

    expect(prepared.map(({ place }) => place)).toEqual([2]);
  });

  it("keeps each colony's targets from frame to frame", () => {
    const { fake, prepare } = cellsPass();

    const [first] = prepare([gpuColony('slime')]);
    const made = fake.callsOf('createFramebuffer');
    const [second] = prepare([gpuColony('slime')]);

    expect(second.targets).toBe(first.targets);
    expect(fake.callsOf('createFramebuffer')).toBe(made);
  });
});
