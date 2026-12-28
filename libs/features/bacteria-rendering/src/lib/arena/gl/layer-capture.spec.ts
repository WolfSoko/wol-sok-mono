import type { PaintedColony } from '../arena-painter';
import { fakeGl } from '../../gl/testing/fake-gl';
import { captureLayers, keepBox } from './layer-capture';
import { passMargins, type PreparedColony } from './passes/colony-cells-pass';

describe('keepBox', () => {
  it('blacks out what lies outside the box', () => {
    const layer = {
      label: 'cells',
      width: 3,
      height: 2,
      pixels: new Uint8Array(3 * 2 * 4).fill(9),
    };

    keepBox(layer, [1, 0, 2, 1]);

    const kept = Array.from({ length: 6 }, (_, i) => layer.pixels[i * 4]);
    expect(kept).toEqual([0, 9, 0, 0, 0, 0]);
  });
});

describe('captureLayers', () => {
  const ARENA = { width: 40, height: 40 };
  const FRAME = { view: { x: 0, y: 0, ...ARENA }, width: 2, height: 2 };
  const BOUNDS = { minX: 20, minY: 20, maxX: 20, maxY: 20 };

  /** A context whose reads give the target's number, plus the row. */
  function readableGl() {
    const fake = fakeGl();
    let bound: { reads?: number } | null = null;
    const gl = fake.gl as unknown as Record<string, jest.Mock>;
    gl['bindFramebuffer'].mockImplementation((_, framebuffer) => {
      bound = framebuffer;
    });
    gl['readPixels'].mockImplementation(
      (_x, _y, width, height, _f, _t, pixels: Uint8Array) => {
        for (let y = 0; y < height; y++) {
          pixels.fill(
            (bound?.reads ?? 0) + y,
            y * width * 4,
            (y + 1) * width * 4
          );
        }
      }
    );
    return fake.gl;
  }

  const target = (reads: number) => ({ texture: {}, framebuffer: { reads } });

  it("turns the frame the right way up and keeps only each colony's fresh box", () => {
    const prepared = {
      place: 1,
      bounds: BOUNDS,
      margin: passMargins(0),
      targets: { cells: target(100), density: target(150) },
    } as unknown as PreparedColony;

    const [trail, cells, density] = captureLayers(readableGl(), ARENA, {
      lastFrame: target(7),
      viewport: FRAME,
      painted: [],
      prepared: [prepared],
    });

    expect([trail.pixels[0], trail.pixels[2 * 4]]).toEqual([8, 7]);
    expect([cells.label, density.label]).toEqual([
      'colony 2 cells',
      'colony 2 density',
    ]);
    const at = (pixels: Uint8Array, x: number, y: number) =>
      pixels[(y * ARENA.width + x) * 4];
    // The cells are fresh 8 out, the density only as far as it was blurred.
    expect([at(cells.pixels, 12, 20), at(cells.pixels, 11, 20)]).toEqual([
      120, 0,
    ]);
    expect([at(density.pixels, 16, 20), at(density.pixels, 15, 20)]).toEqual([
      170, 0,
    ]);
  });

  it('captures the glow only of a frame with a GPU colony', () => {
    const labels = (painted: PaintedColony[]) =>
      captureLayers(readableGl(), ARENA, {
        lastFrame: target(0),
        viewport: FRAME,
        painted,
        prepared: [],
      }).map(({ label }) => label);
    const gpu = { kind: 'state', effects: {} } as unknown as PaintedColony;

    expect(labels([])).toEqual(['trail']);
    expect(labels([gpu])).toEqual(['trail', 'glow']);
  });
});
